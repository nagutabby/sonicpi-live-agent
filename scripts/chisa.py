#!/usr/bin/env python3
"""知声(日本語)と Chis-A(英語)で歌わせるためのファイルを作り(VoiSona Song)、書き出した歌声を Sonic Pi 用に切り出す。

  chisa.py build   <phrase.json> [--template T.tssln] [--musicxml-only]
  chisa.py clip    <書き出した.wav> [--build X.build.json] [--lead-beats N]
  chisa.py inspect <project.tssln>     (GUI で直して保存した内容を数値で読む)

VoiSona にはコマンド操作がないので、歌声の合成と書き出しは、ユーザーが VoiSona の画面で行う。

build は work/vocals/<phrase名>_vN.{tssln,musicxml,build.json} を作る(既存は上書きせず版を進める)。
.tssln は、ユーザーが VoiSona で一度だけ保存した雛形の曲の中身を差し替えて作る。雛形は声ごとに 1 つ
(知声: work/vocals/template.tssln、Chis-A: work/vocals/template_en.tssln)。
雛形がないときは MusicXML だけを作る(表情の曲線は入らない)。

phrase.json の形(4/4。書き方は docs/vocal-tuning.md):
  {"voice": "chisei", "bpm": 120, "global": {"alpha": 0.0},
   "notes": [["き", "C5", 1], ["", "", 1],
             {"lyric": "み", "pitch": "A4", "beats": 2, "scoop": true, "vib": {"amp": 40, "freq": 5.5}}]}
  音名が空なら休符。true は既定値を使う。voice は chisei(知声。省略時)か chis-a(英語の Chis-A)。
"""

from __future__ import annotations

import argparse
import json
import math
import re
import subprocess
import sys
import wave
from dataclasses import dataclass
from pathlib import Path
from xml.sax.saxutils import escape

import numpy as np
import tssln
from common import WORK

VOCALS = WORK / "vocals"
LEAD_BEATS = 4.0          # 曲の頭に 1 小節の無音を置く(最初の子音が前にはみ出せるように)
CLOCKS_PER_BEAT = 960     # .tssln の Clock / Duration
FRAME = 0.005             # パラメータ曲線の 1 目盛り(秒)
STEP_BEATS = 0.125        # 32 分音符
STEPS = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
NAMES = ("C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B")
# 強弱記号の数値は VoiSona で未確認(空のプロジェクトの既定値 5 を mf とみなす)
DYNAMICS = {"ppp": 1, "pp": 2, "p": 3, "mp": 4, "mf": 5, "f": 6, "ff": 7, "fff": 8}
GLOBALS = {"tune": "GlobalTune", "vib_amp": "GlobalVibAmp", "vib_frq": "GlobalVibFrq",
           "alpha": "GlobalAlpha", "husky": "GlobalHusky"}
# 声ごとの設定。音域とテンポは公式の推奨
VOICES = {
    "chisei": {"name": "知声", "language": "ja_JP", "template": "template.tssln",
               "range": ("G3", "D5"), "tempo": (80, 145), "say": "Kyoko"},
    "chis-a": {"name": "Chis-A", "language": "en_US", "template": "template_en.tssln",
               "range": ("F3", "D5"), "tempo": (70, 145), "say": "Samantha"},
}
# 表情の既定値と、受け付ける範囲。根拠は docs/vocal-tuning.md
EXPRESSIONS = {
    "vib": {"amp": (40, 0, 200), "freq": (5.5, 1, 12), "delay": (300, 0, 5000), "fade": (200, 0, 5000)},
    "scoop": {"cents": (80, 0, 1200), "ms": (120, 5, 1000)},
    "fall": {"cents": (150, 0, 2400), "ms": (150, 5, 2000)},
    "glide": {"ms": (120, 5, 1000)},
    "overshoot": {"cents": (None, 0, 600), "ms": (107, 20, 500)},
    "prep": {"cents": (None, 0, 600), "ms": (145, 20, 500)},
}
OVERSHOOT_ZETA = 0.5422   # Saitou et al. 2004 の 2 次系の減衰係数
ATTRS = {"breath": "Breath", "accent": "Accent", "staccato": "Staccato"}


@dataclass
class Note:
    lyric: str
    midi: int | None
    beats: float
    opts: dict
    start: float = 0.0    # フレーズの頭からの拍


def parse_pitch(name: str) -> int:
    m = re.fullmatch(r"([A-G])([#b]?)(\d)", name)
    if not m:
        raise ValueError(f"音名が読めません: {name!r}(例: C5, Bb4, F#3)")
    return STEPS[m.group(1)] + {"": 0, "#": 1, "b": -1}[m.group(2)] + 12 * (int(m.group(3)) + 1)


def pitch_name(midi: int) -> str:
    return f"{NAMES[midi % 12]}{midi // 12 - 1}"


def _number(where: str, v, low: float, high: float) -> float:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not low <= v <= high:
        raise ValueError(f"{where} は {low}〜{high} の数値にする: {v!r}")
    return float(v)


def parse_note(raw) -> Note:
    """[歌詞, 音名, 拍] または {"lyric", "pitch", "beats", 表情…} を読む。"""
    if isinstance(raw, dict):
        d = dict(raw)
        lyric, pitch, beats = d.pop("lyric", ""), d.pop("pitch", ""), d.pop("beats", None)
    elif isinstance(raw, list) and len(raw) == 3:
        (lyric, pitch, beats), d = raw, {}
    else:
        raise ValueError(f"音符の形が違います: {raw!r}([歌詞, 音名, 拍] か {{…}})")
    beats = _number("beats", beats, STEP_BEATS, 64)
    if abs(beats / STEP_BEATS - round(beats / STEP_BEATS)) > 1e-9:
        raise ValueError(f"長さは 32 分音符(0.125 拍)の倍数にする: {beats}")
    opts: dict = {}
    for key, v in d.items():
        if key in EXPRESSIONS:
            spec = EXPRESSIONS[key]
            if v is False and key == "vib":
                opts[key] = False   # ビブラートを消す
                continue
            v = {} if v is True else v
            if not isinstance(v, dict) or set(v) - set(spec):
                raise ValueError(f"{key} は true か {sorted(spec)} を持つオブジェクト: {v!r}")
            opts[key] = {k: _number(f"{key}.{k}", v[k], lo, hi) if k in v else default
                         for k, (default, lo, hi) in spec.items()}
        elif key in ATTRS:
            opts[key] = bool(v)
        elif key == "slur" and v in ("start", "stop"):
            opts[key] = v
        elif key == "dyn" and v in DYNAMICS:
            opts[key] = v
        elif key == "gain_db":
            opts[key] = _number("gain_db", v, -24, 12)
        elif key == "ph" and isinstance(v, str) and v:
            opts[key] = v
        else:
            raise ValueError(f"対応していない指定: {key}={v!r}")
    midi = parse_pitch(pitch) if pitch else None
    if midi is None and opts:
        raise ValueError(f"休符に指定は付けられません: {sorted(opts)}")
    if midi is not None and not lyric:
        raise ValueError(f"音符に歌詞がありません(休符は音名を空に): {pitch}")
    return Note(lyric, midi, beats, opts)


def voice_of(spec: dict) -> str:
    voice = spec.get("voice", "chisei")
    if voice not in VOICES:
        raise ValueError(f"voice に使えるのは {sorted(VOICES)}: {voice!r}")
    return voice


def words(notes: list[Note]) -> list[tuple[str, float, float]]:
    """英語の音節を単語にまとめる(「-」で始まる音符は前の単語の続き)。(単語, 開始拍, 拍数)。"""
    out: list[tuple[str, float, float]] = []
    for note in notes:
        if note.midi is None:
            continue
        if note.lyric.startswith("-") and out:
            text, start, _ = out[-1]
            out[-1] = (text + note.lyric[1:], start, note.start + note.beats - start)
        else:
            out.append((note.lyric.rstrip("/"), note.start, note.beats))
    return out


def load_phrase(spec: dict) -> tuple[float, list[Note], dict]:
    voice_of(spec)
    bpm = _number("bpm", spec.get("bpm"), 20, 400)
    notes, pos = [], 0.0
    for i, raw in enumerate(spec.get("notes") or [], 1):
        try:
            note = parse_note(raw)
        except ValueError as e:
            raise ValueError(f"{i}番目: {e}") from None
        note.start, pos = pos, pos + note.beats
        notes.append(note)
    if not notes or abs(pos / 4 - round(pos / 4)) > 1e-9:
        raise ValueError(f"合計は 4 拍の倍数にする(今は {pos:g} 拍)")
    globals_ = spec.get("global") or {}
    if set(globals_) - set(GLOBALS):
        raise ValueError(f"global に使えるのは {sorted(GLOBALS)}")
    for k, v in globals_.items():
        _number(f"global.{k}", v, -10, 10)
    return bpm, notes, globals_


# ---- 表情の曲線 ----

def _frame(beat: float, bpm: float) -> int:
    return round((beat + LEAD_BEATS) * 60 / bpm / FRAME)


def pitch_offsets(notes: list[Note], i: int, frames: int) -> dict[int, float]:
    """音符 i の表情による、譜面の音高からのずれ(セント)。音符の頭からのフレーム番号 → 値。"""
    note = notes[i]
    prev = notes[i - 1] if i > 0 and notes[i - 1].midi is not None else None
    nxt = notes[i + 1] if i + 1 < len(notes) and notes[i + 1].midi is not None else None
    out: dict[int, float] = {}

    def add(k: int, cents: float) -> None:
        if 0 <= k < frames:
            out[k] = out.get(k, 0.0) + cents

    def span(ms: float) -> int:
        return max(2, min(frames, round(ms / 1000 / FRAME)))

    def need(other: Note | None, key: str, word: str) -> int:
        if other is None:
            raise ValueError(f"{pitch_name(note.midi)}「{note.lyric}」: {key} は{word}の音符が続いているときだけ使える")
        return (note.midi - other.midi) * 100

    if "glide" in note.opts and "overshoot" in note.opts:
        raise ValueError(f"「{note.lyric}」: glide と overshoot はどちらか一方にする")
    if o := note.opts.get("scoop"):
        n = span(o["ms"])
        for k in range(n):
            add(k, -o["cents"] * (1 - math.sin(math.pi / 2 * k / (n - 1))))
    if o := note.opts.get("glide"):
        step, n = need(prev, "glide", "前"), span(o["ms"])
        for k in range(n):
            add(k, -step * (1 + math.cos(math.pi * k / (n - 1))) / 2)
    if o := note.opts.get("overshoot"):
        step = need(prev, "overshoot", "前")
        if step == 0:
            raise ValueError(f"「{note.lyric}」: overshoot は前の音と高さが違うときだけ使える")
        z = OVERSHOOT_ZETA
        wd = math.pi / (o["ms"] / 1000)         # 行き過ぎが最大になる時刻が ms
        wn = wd / math.sqrt(1 - z * z)
        natural = math.exp(-math.pi * z / math.sqrt(1 - z * z)) * abs(step)
        scale = 1.0 if o["cents"] is None else o["cents"] / natural
        for k in range(span(o["ms"] * 3)):
            t = k * FRAME
            r = 1 - math.exp(-z * wn * t) * (math.cos(wd * t) + z / math.sqrt(1 - z * z) * math.sin(wd * t))
            add(k, step * (r - 1) * (scale if r > 1 else 1.0))
    if o := note.opts.get("fall"):
        n = span(o["ms"])
        for k in range(n):
            add(frames - n + k, -o["cents"] * (k / (n - 1)) ** 2)
    if o := note.opts.get("prep"):
        step = -need(nxt, "prep", "次")          # 次の音への動き(セント)
        if step == 0:
            raise ValueError(f"「{note.lyric}」: prep は次の音と高さが違うときだけ使える")
        amp = 0.06 * abs(step) if o["cents"] is None else o["cents"]
        n = span(o["ms"])
        for k in range(n):
            add(frames - n + k, -math.copysign(amp, step) * math.sin(math.pi * k / (n - 1)))
    return out


def curves(bpm: float, notes: list[Note]) -> dict[str, dict[int, float]]:
    """曲の頭からのフレーム番号 → 値。LogF0 は ln(Hz)、VibAmp はセント(±)、VibFrq は Hz。"""
    log_f0: dict[int, float] = {}
    amp: dict[int, float] = {}
    frq: dict[int, float] = {}
    for i, note in enumerate(notes):
        if note.midi is None:
            continue
        f0, f1 = _frame(note.start, bpm), _frame(note.start + note.beats, bpm)
        for k, cents in pitch_offsets(notes, i, f1 - f0).items():
            midi = note.midi + cents / 100
            log_f0[f0 + k] = math.log(440 * 2 ** ((midi - 69) / 12))
        vib = note.opts.get("vib")
        if vib is None:
            continue
        for k in range(f1 - f0):
            if vib is False:
                amp[f0 + k] = 0.0
                continue
            since = k * FRAME * 1000 - vib["delay"]
            ramp = 0.0 if since < 0 else min(1.0, since / vib["fade"]) if vib["fade"] else 1.0
            amp[f0 + k] = vib["amp"] * ramp
            frq[f0 + k] = vib["freq"]
    return {"LogF0": log_f0, "VibAmp": amp, "VibFrq": frq}


def curve_node(name: str, values: dict[int, float]) -> tssln.Node:
    runs: list[list] = []  # [開始, 長さ, 値]
    for index in sorted(values):
        v = float(values[index])
        if runs and runs[-1][0] + runs[-1][1] == index and runs[-1][2] == v:
            runs[-1][1] += 1
        else:
            runs.append([index, 1, v])
    data = []
    for index, repeat, v in runs:
        attrs: dict = {"Index": index}
        if repeat > 1:
            attrs["Repeat"] = repeat
        attrs["Value"] = v
        data.append(tssln.Node("Data", attrs))
    return tssln.Node(name, {"Length": runs[-1][0] + runs[-1][1] + 500}, data)


# ---- .tssln ----

def singing_state(root: tssln.Node) -> tuple[tssln.Node, tssln.Node]:
    """最初の歌トラックと、その中身(StateInformation)。"""
    tracks = root.child("Tracks")
    for track in tracks.all("Track") if tracks else []:
        data = track.attrs.get("PluginData")
        if track.attrs.get("Type") == 0 and isinstance(data, bytes) and data.startswith(b"StateInformation\0"):
            return track, tssln.loads(data)
    raise ValueError("歌のトラックがありません(VoiSona Song で保存した .tssln を指定する)")


def build_tssln(template: bytes, bpm: float, notes: list[Note], globals_: dict, title: str,
                voice: str = "chisei") -> tuple[bytes, list[str]]:
    root = tssln.loads(template)
    track, state = singing_state(root)
    warns = []
    info = state.child("VoiceInformation")
    want = VOICES[voice]
    if info is None or info.attrs.get("Language") != want["language"]:
        found = "なし" if info is None else f"{info.attrs.get('CharacterName')} / {info.attrs.get('Language')}"
        warns.append(f"雛形の声が {want['name']}({want['language']})ではないようです(雛形: {found})。"
                     f"VoiSona で {want['name']} を選んで雛形を保存し直す")

    old_score = (state.child("Song") or tssln.Node("Song")).child("Score")
    key = old_score.child("Key") if old_score else None
    score = [key or tssln.Node("Key", {"Clock": 0, "Fifths": 0, "Mode": 0}),
             tssln.Node("Dynamics", {"Clock": 0, "Value": DYNAMICS["mf"]})]
    for note in notes:
        if note.midi is None:
            continue
        clock = round((note.start + LEAD_BEATS) * CLOCKS_PER_BEAT)
        if "dyn" in note.opts:
            score.append(tssln.Node("Dynamics", {"Clock": clock, "Value": DYNAMICS[note.opts["dyn"]]}))
        attrs: dict = {"Clock": clock, "Duration": round(note.beats * CLOCKS_PER_BEAT),
                       "PitchStep": note.midi % 12, "PitchOctave": note.midi // 12 - 1,
                       "Lyric": note.lyric, "Syllabic": 0}
        if "ph" in note.opts:
            attrs["Phoneme"] = note.opts["ph"]
        attrs.update({name: True for k, name in ATTRS.items() if note.opts.get(k)})
        if "slur" in note.opts:
            attrs["SlurStart" if note.opts["slur"] == "start" else "SlurStop"] = True
        score.append(tssln.Node("Note", attrs))

    song = tssln.Node("Song", children=[
        tssln.Node("Tempo", children=[tssln.Node("Sound", {"Clock": 0, "Tempo": float(bpm)})]),
        tssln.Node("Beat", children=[tssln.Node("Time", {"Clock": 0, "Beats": 4, "BeatType": 4})]),
        tssln.Node("Score", old_score.attrs if old_score else {}, score),
    ])
    old_param = state.child("Parameter")
    param = tssln.Node("Parameter", old_param.attrs if old_param else {},
                       [curve_node(n, v) for n, v in curves(bpm, notes).items() if v])
    params = state.child("GlobalParameters") or tssln.Node(
        "GlobalParameters", {"GlobalTune": 0.0, "GlobalVibAmp": 1.0, "GlobalVibFrq": 1.0,
                             "GlobalAlpha": 0.0, "GlobalHusky": 0.0})
    params.attrs.update({GLOBALS[k]: float(v) for k, v in globals_.items()})

    for new in (params, song, param):
        for i, c in enumerate(state.children):
            if c.name == new.name:
                state.children[i] = new
                break
        else:
            state.children.append(new)
    track.attrs["PluginData"] = tssln.dumps(state)
    track.attrs["Name"] = title
    # ほかの歌トラックは外す(雛形の音が混じらないように)。空のオーディオトラックなどは残す
    tracks = root.child("Tracks")
    tracks.children = [c for c in tracks.children if c is track or c.attrs.get("Type") != 0]
    return tssln.dumps(root), warns


# ---- MusicXML(VoiSona の公式の読み込み形式。表情の曲線は持てない)----

XML_TYPES = {4.0: "whole", 2.0: "half", 1.0: "quarter", 0.5: "eighth", 0.25: "16th", 0.125: "32nd"}
DIVISIONS = 8


def build_musicxml(bpm: float, notes: list[Note], title: str) -> str:
    """頭に 1 小節の休符を置き、小節をまたぐ音はタイで分ける。"""
    measures: dict[int, list[str]] = {0: [f"<note><rest/><duration>{4 * DIVISIONS}</duration></note>"]}
    for note in notes:
        pos, end = note.start + LEAD_BEATS, note.start + note.beats + LEAD_BEATS
        first = True
        while pos < end - 1e-9:
            bar = int(pos // 4 + 1e-9)
            beats = min(end, 4 * (bar + 1)) - pos
            last = pos + beats >= end - 1e-9
            measures.setdefault(bar, []).append(_note_xml(note, beats, first, last))
            pos, first = pos + beats, False
    body = []
    for bar in sorted(measures):
        head = ""
        if bar == 0:
            head = (f"<attributes><divisions>{DIVISIONS}</divisions><key><fifths>0</fifths></key>"
                    "<time><beats>4</beats><beat-type>4</beat-type></time>"
                    "<clef><sign>G</sign><line>2</line></clef></attributes>"
                    "<direction><direction-type><metronome><beat-unit>quarter</beat-unit>"
                    f"<per-minute>{bpm:g}</per-minute></metronome></direction-type>"
                    f"<sound tempo=\"{bpm:g}\"/></direction>")
        body.append(f"<measure number=\"{bar + 1}\">{head}{''.join(measures[bar])}</measure>")
    return ("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<score-partwise version=\"3.1\">"
            f"<part-list><score-part id=\"P1\"><part-name>{escape(title)}</part-name></score-part></part-list>"
            f"<part id=\"P1\">{''.join(body)}</part></score-partwise>\n")


def _note_xml(note: Note, beats: float, first: bool, last: bool) -> str:
    kind = f"<type>{XML_TYPES[beats]}</type>" if beats in XML_TYPES else ""
    dur = f"<duration>{round(beats * DIVISIONS)}</duration>"
    if note.midi is None:
        return f"<note><rest/>{dur}{kind}</note>"
    name = NAMES[note.midi % 12]
    alter = {"#": "<alter>1</alter>", "b": "<alter>-1</alter>"}.get(name[1:], "")
    ties = [t for t, on in (("stop", not first), ("start", not last)) if on]
    marks = "".join(f"<tied type=\"{t}\"/>" for t in ties)
    if first and note.opts.get("slur"):
        marks += f"<slur type=\"{note.opts['slur']}\"/>"
    art = "".join(tag for tag, on in (("<accent/>", first and note.opts.get("accent")),
                                      ("<staccato/>", last and note.opts.get("staccato")),
                                      ("<breath-mark/>", last and note.opts.get("breath"))) if on)
    if art:
        marks += f"<articulations>{art}</articulations>"
    dyn = ""
    if first and "dyn" in note.opts:
        dyn = f"<direction><direction-type><dynamics><{note.opts['dyn']}/></dynamics></direction-type></direction>"
    lyric = f"<lyric><syllabic>single</syllabic><text>{escape(note.lyric)}</text></lyric>" if first else ""
    tie_tags = "".join(f'<tie type="{t}"/>' for t in ties)
    notations = f"<notations>{marks}</notations>" if marks else ""
    return (f"{dyn}<note><pitch><step>{name[0]}</step>{alter}<octave>{note.midi // 12 - 1}</octave></pitch>"
            f"{dur}{tie_tags}{kind}{notations}{lyric}</note>")


# ---- 切り出し ----

def decode(wav: Path, sr: int = 48000) -> np.ndarray:
    """どの形式の wav でも、モノラルの float にする。"""
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(wav), "-ar", str(sr), "-ac", "1", "-f", "f32le", "-"],
                       capture_output=True, check=True)
    return np.frombuffer(r.stdout, dtype="<f4").astype(np.float64)


def detect_lead(x: np.ndarray, sr: int, bpm: float, first_note: float) -> tuple[float, float]:
    """(捨てる拍数, 最初の音が出た位置の拍)。書き出しが頭の 1 小節を含むかを、音の出始めで判定する。"""
    peak = np.abs(x).max() if x.size else 0.0
    if peak <= 0:
        raise ValueError("wav が無音です")
    onset = np.argmax(np.abs(x) > 0.02 * peak) / sr * bpm / 60
    lead = min((LEAD_BEATS, 0.0), key=lambda c: abs(onset - (c + first_note)))
    return lead, float(onset)


def clip_audio(x: np.ndarray, sr: int, bpm: float, notes: list[Note], lead: float) -> np.ndarray:
    """lead 拍を捨て、フレーズの拍数で切る。gain_db の抑揚をかけ、末尾を 20ms フェードする。"""
    spb = 60 / bpm
    total = sum(n.beats for n in notes)
    n = round(total * spb * sr)
    y = x[round(lead * spb * sr):][:n]
    y = np.concatenate([y, np.zeros(n - len(y))])
    db = np.zeros(n)
    for note in notes:
        if gain := note.opts.get("gain_db"):
            db[round(note.start * spb * sr):round((note.start + note.beats) * spb * sr)] = gain
    ramp = round(0.02 * sr)
    if db.any():
        db = np.convolve(np.pad(db, ramp // 2, mode="edge"), np.ones(ramp) / ramp, mode="same")[ramp // 2:][:n]
    y = y * 10 ** (db / 20)
    fade = min(n, ramp)
    y[n - fade:] *= np.linspace(1, 0, fade)
    return y


def free_path(path: Path) -> Path:
    i, out = 2, path
    while out.exists():
        out, i = path.with_name(f"{path.stem}{i}{path.suffix}"), i + 1
    return out


# ---- コマンド ----

def next_version(stem: str) -> int:
    pattern = re.compile(rf"{re.escape(stem)}_v(\d+)(?:[._].*)?")
    used = [int(m.group(1)) for p in VOCALS.glob(f"{stem}_v*") if (m := pattern.fullmatch(p.name))]
    return max(used, default=0) + 1


def cmd_build(args: argparse.Namespace) -> int:
    spec = json.loads(args.phrase.read_text(encoding="utf-8"))
    bpm, notes, globals_ = load_phrase(spec)
    voice = voice_of(spec)
    curves(bpm, notes)  # 表情の指定の誤りは、ファイルを書く前に出す
    VOCALS.mkdir(parents=True, exist_ok=True)
    stem = args.phrase.stem
    title = f"{stem}_v{next_version(stem)}"
    template = args.template or VOCALS / VOICES[voice]["template"]
    project, warns = None, []
    if args.template and not template.is_file():
        sys.exit(f"雛形がありません: {template}")
    if not args.musicxml_only and template.is_file():
        project, warns = build_tssln(template.read_bytes(), bpm, notes, globals_, title, voice)
    xml = VOCALS / f"{title}.musicxml"
    xml.write_text(build_musicxml(bpm, notes, title), encoding="utf-8")
    info = VOCALS / f"{title}.build.json"
    info.write_text(json.dumps(spec, ensure_ascii=False, indent=1), encoding="utf-8")
    for w in warns:
        print(f"[警告] {w}")
    if project:
        out = VOCALS / f"{title}.tssln"
        out.write_bytes(project)
        print(f"出力: {out}(VoiSona で開く。表情の曲線と全体の値を含む)")
    else:
        why = "指定により" if args.musicxml_only else f"雛形 {template} がないので"
        print(f"{why} MusicXML だけを作りました。表情の曲線・全体の値・音素指定は入りません(docs/chisa.md)")
    print(f"出力: {xml}(VoiSona の「インポート」でも読める)")
    print(f"次: VoiSona({VOICES[voice]['name']})で聴いて直し、WAV を {VOCALS / f'{title}.wav'} に書き出す → chisa.py clip")
    return 0


def cmd_clip(args: argparse.Namespace) -> int:
    info = args.build or args.wav.with_name(f"{args.wav.stem}.build.json")
    if not info.is_file():
        sys.exit(f"ビルドの記録がありません: {info}(--build で指定する)")
    bpm, notes, _ = load_phrase(json.loads(info.read_text(encoding="utf-8")))
    x = decode(args.wav)
    first = next(n.start for n in notes if n.midi is not None)
    lead, onset = detect_lead(x, 48000, bpm, first)
    if args.lead_beats is not None:
        lead = args.lead_beats
    elif abs(onset - (lead + first)) > 1:
        print(f"[警告] 音の出始め({onset:.2f} 拍)が譜面と合いません。--lead-beats で指定して確かめる")
    y = clip_audio(x, 48000, bpm, notes, lead)
    peak = np.abs(y).max()
    if peak > 0.99:
        y *= 0.94 / peak
        print(f"[警告] gain_db の適用で 0dBFS を超えるので、全体を {20 * math.log10(0.94 / peak):.1f}dB 下げました")
        peak = 0.94
    out = free_path(args.wav.with_name(f"{args.wav.stem}_clip.wav"))
    with wave.open(str(out), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(48000)
        w.writeframes((y * 32767).astype("<i2").tobytes())
    total = sum(n.beats for n in notes)
    print(f"出力: {out}({total:g} 拍 @ {bpm:g} BPM、頭 {lead:g} 拍を捨てた、最初の音は {onset:.2f} 拍目、"
          f"ピーク {20 * math.log10(max(peak, 1e-9)):.1f}dBFS)")
    return 0


def expand_curve(node: tssln.Node) -> dict[int, float]:
    out: dict[int, float] = {}
    index = 0
    for data in node.all("Data"):
        index = data.attrs.get("Index", index)
        for _ in range(data.attrs.get("Repeat", 1)):
            out[index] = data.attrs["Value"]
            index += 1
    return out


def inspect_report(data: bytes) -> list[str]:
    _, state = singing_state(tssln.loads(data))
    lines = []
    if voice := state.child("VoiceInformation"):
        lines.append("ボイス: " + " ".join(str(voice.attrs.get(k)) for k in ("CharacterName", "Language", "VoiceVersion")))
    if params := state.child("GlobalParameters"):
        lines.append("全体: " + " ".join(f"{k}={params.attrs[v]:g}" for k, v in GLOBALS.items() if v in params.attrs))
    song = state.child("Song")
    if song is None:
        return [*lines, "曲は空です"]
    sounds = song.child("Tempo").all("Sound")
    bpm = sounds[0].attrs["Tempo"]
    lines.append(f"テンポ: {bpm:g}" + ("(途中で変わる。下の秒は最初のテンポで計算)" if len(sounds) > 1 else ""))
    param = state.child("Parameter") or tssln.Node("Parameter")
    found = {c.name: expand_curve(c) for c in param.children}
    if found:
        lines.append("曲線: " + ", ".join(f"{k}({len(v)}目盛り)" for k, v in found.items()))
    score = song.child("Score")
    for note in score.all("Note") if score else []:
        a = note.attrs
        midi = a["PitchStep"] + 12 * (a["PitchOctave"] + 1)
        start, dur = a["Clock"] / CLOCKS_PER_BEAT, a["Duration"] / CLOCKS_PER_BEAT
        span = range(round(start * 60 / bpm / FRAME), round((start + dur) * 60 / bpm / FRAME))
        line = f"{start:7.3f}拍 {dur:5.3f} {pitch_name(midi):4} {a['Lyric']}"
        line += f" /{a['Phoneme']}/" if a.get("Phoneme") else ""
        line += "".join(f" {k}={a[k]}" for k in ("NoteLanguage", "Syllabic") if a.get(k))
        line += "".join(f" [{name}]" for name in (*ATTRS.values(), "SlurStart", "SlurStop") if a.get(name))
        pitch = [1200 * math.log2(math.exp(v) / 440) + 6900 - midi * 100
                 for k in span if (v := found.get("LogF0", {}).get(k)) is not None]
        if pitch:
            line += f"  ピッチ {min(pitch):+.0f}〜{max(pitch):+.0f}セント"
        if amp := [v for k in span if (v := found.get("VibAmp", {}).get(k)) is not None]:
            line += f"  ビブラート深さ 最大{max(amp):.0f}"
        if frq := [v for k in span if (v := found.get("VibFrq", {}).get(k)) is not None]:
            line += f" 速さ {sum(frq) / len(frq):.1f}Hz"
        lines.append(line)
    return lines


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="command", required=True)
    b = sub.add_parser("build")
    b.add_argument("phrase", type=Path)
    b.add_argument("--template", type=Path, help="雛形の .tssln(既定は声ごと。template.tssln / template_en.tssln)")
    b.add_argument("--musicxml-only", action="store_true", help=".tssln を作らない")
    c = sub.add_parser("clip")
    c.add_argument("wav", type=Path)
    c.add_argument("--build", type=Path, help="対応する .build.json(既定は wav と同じ名前)")
    c.add_argument("--lead-beats", type=float)
    i = sub.add_parser("inspect")
    i.add_argument("project", type=Path)
    args = ap.parse_args()
    try:
        if args.command == "build":
            return cmd_build(args)
        if args.command == "clip":
            return cmd_clip(args)
        print("\n".join(inspect_report(args.project.read_bytes())))
        return 0
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as e:
        print(f"失敗: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
