#!/usr/bin/env python3
"""DAW のメロディを、シラブルを入れたボーカルの譜面(JSON)にする(音は出さない)。

  melody_to_vocal.py <曲の名前> [--track id] [--syllable ら[,な…]] [--voice chisei|chis-a] [--bars 1-8]

音の高さと打ち始めは変えない。半拍より短い空きは、前の音を伸ばして埋める(件数を知らせる)。
出力は work/vocals/NN_<曲の名前>_syl.json(番号を進める。上書きしない)。
フレーズと小節ごとの音の数も出す(作詞で音の数を合わせるため)。

終了コード: 0 = 書き出した、2 = 曲やトラックが読めない。
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from check_melody import REST, line_of, phrases_of, pick_track
from chisa import NAMES, VOICES
from common import WORK
from daw_codegen import ident, validate

GRID = 0.125                                  # 32分音符(譜面の長さの刻み)
DEFAULT_SYLLABLE = {"chisei": "ら", "chis-a": "la"}
LONG = 1.5                                    # この拍数以上は、伸ばす音


def snap(beat: float) -> float:
    return round(beat / GRID) * GRID


def pitch(midi: int) -> str:
    return f"{NAMES[midi % 12]}{midi // 12 - 1}"


def bar_range(line: list, text: str | None, meter: int, total: int) -> tuple[int, int]:
    """(最初の小節, 最後の小節)。1 始まり。指定がなければ、音がある小節。"""
    if not text:
        return int(line[0][0] // meter) + 1, int(line[-1][0] // meter) + 1
    m = re.fullmatch(r"(\d+)(?:-(\d+))?", text)
    a, b = (int(m.group(1)), int(m.group(2) or m.group(1))) if m else (0, 0)
    if not 1 <= a <= b <= total:
        raise ValueError(f"--bars は 1-{total} の中で指定してください: {text}")
    return a, b


def convert(project: dict, track: str | None, syllables: list[str], voice: str, bars: str | None):
    """(譜面の dict, 小節の範囲, 拍に直した線, 埋めた空きの数)。project は validate 済み。"""
    meter = project["meter"]
    if meter != 4:
        raise ValueError("ボーカルの譜面は 4/4 だけに対応しています")
    line = line_of(pick_track(project, track)["notes"])
    if not line:
        raise ValueError("メロディに音がありません")
    first, last = bar_range(line, bars, meter, project["bars"])
    begin, end = (first - 1) * meter, last * meter

    placed: dict[float, tuple[int, float]] = {}
    for beat, midi, length in line:
        if not begin <= beat < end:
            continue
        on = snap(beat - begin)
        if on < end - begin and (on not in placed or midi > placed[on][0]):
            placed[on] = (midi, max(snap(length), GRID))
    if not placed:
        raise ValueError(f"{first}〜{last}小節目に音がありません")

    notes: list = []
    used: list = []                            # (位置, MIDI, 長さ)
    onsets = sorted(placed)
    filled = 0

    def rest(beats: float) -> None:
        if beats > 0:
            notes.append(["", "", beats])

    rest(onsets[0])
    for i, on in enumerate(onsets):
        midi, length = placed[on]
        nxt = onsets[i + 1] if i + 1 < len(onsets) else end - begin
        length = min(length, nxt - on)
        gap = nxt - on - length
        if 0 < gap < REST:
            length, gap = length + gap, 0.0
            filled += 1
        notes.append([syllables[i % len(syllables)], pitch(midi), length])
        used.append((on, midi, length))
        rest(gap)
    spec = {"bpm": project["bpm"], "voice": voice, "notes": notes}
    return spec, (first, last), used, filled


def report(used: list, first: int, meter: int = 4) -> list[str]:
    """作詞で使う、フレーズと小節ごとの数。"""
    def where(beat: float) -> str:
        return f"{int(beat // meter) + first}小節目の{beat % meter + 1:g}拍目"

    out = []
    for k, p in enumerate(phrases_of(used), 1):
        top = max(p, key=lambda n: n[1])
        longs = [where(n[0]) for n in p if n[2] >= LONG]
        strong = sum(n[0] % meter in (0, meter // 2) for n in p)
        out.append(f"フレーズ{k}: {where(p[0][0])}から {len(p)}音 / 強い拍 {strong}音 / "
                   f"伸ばす音 {'、'.join(longs) or 'なし'} / 一番高い音 {pitch(top[1])}({where(top[0])})")
    counts: dict[int, int] = {}
    for n in used:
        counts[int(n[0] // meter) + first] = counts.get(int(n[0] // meter) + first, 0) + 1
    out.append("小節ごとの音の数: " + " ".join(f"{bar}:{n}" for bar, n in sorted(counts.items())))
    return out


def next_path(folder: Path, name: str) -> Path:
    """NN_<name>_syl.json。NN は、フォルダ内の番号の次。"""
    used = [int(m.group(1)) for f in folder.glob("*") if (m := re.match(r"(\d+)_", f.name))]
    return folder / f"{max(used, default=0) + 1:02d}_{name}_syl.json"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("name", help="曲の名前(work/daw/<名前>.json)")
    ap.add_argument("--track", help="メロディのトラックの id(省略: ミュートしていないメロディが1本のとき)")
    ap.add_argument("--syllable", help="入れるシラブル。コンマで区切ると順にくり返す(既定: ら / la)")
    ap.add_argument("--voice", choices=sorted(VOICES), default="chisei")
    ap.add_argument("--bars", help="小節の範囲(例: 1-8。省略: 音がある小節)")
    args = ap.parse_args(argv)
    name = ident(args.name, "song")
    src = WORK / "daw" / f"{name}.json"
    syllables = [s for s in (args.syllable or DEFAULT_SYLLABLE[args.voice]).split(",") if s]
    try:
        raw = json.loads(src.read_text(encoding="utf-8"))
        project = validate(raw)
        spec, (first, last), used, filled = convert(project, args.track, syllables, args.voice, args.bars)
    except (OSError, ValueError) as e:  # JSONDecodeError は ValueError
        print(f"誤り {src.name}: {e}", file=sys.stderr)
        return 2
    folder = WORK / "vocals"
    folder.mkdir(parents=True, exist_ok=True)
    out = next_path(folder, name)
    lines = ",\n".join("  " + json.dumps(n, ensure_ascii=False) for n in spec["notes"])
    out.write_text(f'{{"bpm": {spec["bpm"]:g}, "voice": "{spec["voice"]}", "notes": [\n{lines}\n]}}\n', encoding="utf-8")
    print(f"書き出しました: {out}({first}〜{last}小節目)")
    print("\n".join(report(used, first)))
    if filled:
        print(f"半拍より短い空きを {filled} か所、前の音を伸ばして埋めました")
    if project.get("tempo"):
        print(f"注意: 曲のテンポの変化は入りません(譜面は {project['bpm']:g} BPM のまま)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
