#!/usr/bin/env python3
"""歌詞つきフレーズ JSON(chisa.py build の入力)を検査する。

  lyric_check.py <phrase.json> [<phrase2.json> …]

誤り(終了コード 2): ファイルが作れない、または歌詞が崩れるもの。
  - 日本語(知声): 1 音符に 2 モーラ以上(母音脱落の「です’」は除く。「きょ」のような拗音は 1 モーラ)/ かな以外の文字 / 半角の '
  - 英語(Chis-A): 英字以外の文字 / 1 音符に 2 語以上 / 前の音がないのに「-」で始まる
  - 合計が 4 拍の倍数でない / 表情の指定の誤り
警告(終了コード 1): 不自然になりやすいもの。
  - 「は」「へ」「を」(助詞なら わ・え・お と発音どおりに書く)
  - 声の推奨音域・推奨テンポの外(知声 G3〜D5・80〜145 / Chis-A F3〜D5・70〜145)
  - フレーズ中の細かい休符(0.5 拍以下)/ ブレスも休符もなく長く続くフレーズ(16 拍超)
  - 16 分音符の連続が長い(4 つ超)/ 1 音だけの母音脱落 / ビブラートが始まる前に音が終わる
参考(終了コードには影響しない): 長い音符(2 拍以上)の母音、多くの音符に同じ表情、英語で音節が複数ありそうな語。
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from chisa import EXPRESSIONS, VOICES, Note, curves, load_phrase, parse_pitch, pitch_name, voice_of

MAX_PHRASE_BEATS = 16.0
ENGLISH = re.compile(r"-?'?[A-Za-z]+(?:'[A-Za-z]*)*[,.!?]?/?")
SMALL = "ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ"
MORA = re.compile(rf"[ぁ-ゖァ-ヺ](?![{SMALL}])|[ぁ-ゖァ-ヺ][{SMALL}]|ー")
PARTICLES = {"は": "わ", "へ": "え", "を": "お"}
VOWEL_ROWS = {"あ": "あかさたなはまやらわがざだばぱ", "い": "いきしちにひみりぎじびぴ", "う": "うくすつぬふむゆるぐずぶぷ",
              "え": "えけせてねへめれげぜでべぺ", "お": "おこそとのほもよろをごぞどぼぽ"}


def vowel_of(ch: str) -> str:
    return next((v for v, row in VOWEL_ROWS.items() if ch in row), "")


def moras(lyric: str) -> list[str] | None:
    """歌詞をモーラに分ける。かな以外が混じれば None。"""
    found = MORA.findall(lyric)
    return found if "".join(found) == lyric else None


def syllables(word: str) -> int:
    """英単語の音節数の見当(母音字のまとまり。語末の黙字の e は数えない)。正確ではない。"""
    w = re.sub(r"[^a-z]", "", word.lower())
    n = len(re.findall(r"[aeiouy]+", w))
    if w.endswith("e") and not w.endswith(("le", "ee")):
        n -= 1
    return max(1, n)


def check_english(note: Note, prev: Note | None, where: str, errors: list[str], infos: list[str]) -> None:
    lyric = note.lyric
    if " " in lyric.strip():
        errors.append(f"{where}: {lyric!r} は 1 音符に 2 語以上。1 音節を 1 音符にする")
    elif not ENGLISH.fullmatch(lyric):
        errors.append(f"{where}: Chis-A の歌詞は英字で書く: {lyric!r}(日本語は知声で歌わせる)")
    elif lyric.startswith("-") and (prev is None or prev.midi is None):
        errors.append(f"{where}: 「{lyric}」は単語の続きの印「-」で始まるが、直前に音符がない")
    elif not lyric.startswith("-") and (n := syllables(lyric)) > 1:
        infos.append(f"{where}: 「{lyric}」は {n} 音節かもしれない。分けるなら 2 つ目以降を「-」で始める(例: li / -ke)")


def check_lyric(note: Note, where: str, errors: list[str], warns: list[str]) -> None:
    lyric = note.lyric
    if "'" in lyric:
        errors.append(f"{where}: 母音脱落は全角の ’ を使う(例: です’)")
        return
    devoice = lyric.endswith("’")
    parts = moras(lyric.removesuffix("’"))
    if not parts or (len(parts) > 1 and not devoice):
        errors.append(f"{where}: 歌詞 {lyric!r} は 1 音符 1 モーラ(かな。拗音は 1 モーラ、っ・ん・ー)にする")
    elif devoice and len(parts) == 1:
        warns.append(f"{where}: 「{lyric}」は母音が 1 つだけなので脱落しない。前のかなと同じ音符にする(例: です’)")
    if lyric in PARTICLES:
        warns.append(f"{where}: 「{lyric}」は助詞なら「{PARTICLES[lyric]}」と発音どおりに書く")


def check(spec: dict) -> tuple[list[str], list[str], list[str]]:
    errors: list[str] = []
    warns: list[str] = []
    infos: list[str] = []
    try:
        bpm, notes, _ = load_phrase(spec)
        curves(bpm, notes)
        key = voice_of(spec)
    except (ValueError, TypeError) as e:
        return [str(e)], warns, infos
    voice = VOICES[key]
    low, high = voice["tempo"]
    if not low <= bpm <= high:
        warns.append(f"テンポ {bpm:g} は {voice['name']} の推奨({low}〜{high})の外")
    phrase_beats, run16 = 0.0, 0
    for i, note in enumerate(notes):
        where = f"{i + 1}番目(小節{int(note.start // 4) + 1})"
        if note.midi is None:
            inside = phrase_beats and i + 1 < len(notes) and notes[i + 1].midi is not None
            if inside and note.beats <= 0.5:
                warns.append(f"{where}: フレーズ中の細かい休符({note.beats:g} 拍)。ブレス音が入ることがある(聴いて確かめる)")
            if note.beats >= 1:
                phrase_beats = 0.0
            run16 = 0
            continue
        if key == "chisei":
            check_lyric(note, where, errors, warns)
        else:
            check_english(note, notes[i - 1] if i else None, where, errors, infos)
        low, high = voice["range"]
        if not parse_pitch(low) <= note.midi <= parse_pitch(high):
            warns.append(f"{where}: {pitch_name(note.midi)} は {voice['name']} の推奨音域({low}〜{high})の外")
        if key == "chisei" and note.beats >= 2 and (v := vowel_of(note.lyric[0])):
            infos.append(f"{where}: 長い音符({note.beats:g} 拍)の母音は「{v}」。伸ばした先が聴きやすいかを聴いて確かめる")
        if (vib := note.opts.get("vib")) and vib["delay"] >= note.beats * 60000 / bpm:
            warns.append(f"{where}: ビブラートの delay {vib['delay']:g}ms が音の長さ以上で、かからない")
        run16 = run16 + 1 if note.beats == 0.25 else 0
        if run16 == 5:
            warns.append(f"{where}: 16 分音符が 5 つ以上続く(歌詞が詰まって聞こえやすい)")
        phrase_beats += note.beats
        if note.opts.get("breath") or i == len(notes) - 1 or (notes[i + 1].midi is None and notes[i + 1].beats >= 1):
            if phrase_beats > MAX_PHRASE_BEATS:
                warns.append(f"{where}: 息継ぎなしで {phrase_beats:g} 拍続く(breath か 1 拍以上の休符を)")
            phrase_beats = 0.0
    sung = [n for n in notes if n.midi is not None]
    for key in EXPRESSIONS:
        used = sum(1 for n in sung if n.opts.get(key))
        if len(sung) >= 4 and used > len(sung) / 2:
            infos.append(f"{key} が {used}/{len(sung)} 音符に付いている(聴かせたい音に絞ると単調になりにくい)")
    return errors, warns, infos


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("phrases", nargs="+", type=Path)
    args = ap.parse_args()
    worst = 0
    for path in args.phrases:
        try:
            spec = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as e:
            print(f"{path}: 読めません({e})")
            worst = 2
            continue
        errors, warns, infos = check(spec)
        print(f"{path}: 誤り {len(errors)} / 警告 {len(warns)}")
        for lvl, msgs in (("誤り", errors), ("警告", warns), ("参考", infos)):
            for m in msgs:
                print(f"  [{lvl}] {m}")
        worst = max(worst, 2 if errors else 1 if warns else 0)
    return worst


if __name__ == "__main__":
    sys.exit(main())
