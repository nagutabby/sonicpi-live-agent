#!/usr/bin/env python3
"""メロディの歌いやすさを、数値で確かめる(音は出さない)。

  check_melody.py <曲の名前> [--track id] [--voice chisei|chis-a]

`work/daw/<名前>.json` のメロディのトラックを読み、目安(docs/melody.md)から外れた所を知らせる。
目安はポップス・歌謡曲の基準で、外れても誤りではない。口ずさめるかは、聴いて決める。

終了コード: 0 = 目安の中、1 = 警告あり、2 = 曲やトラックが読めない。
"""

from __future__ import annotations

import argparse
import json
import sys

from common import WORK
from daw_codegen import CHORD_TYPES, ROOTS, ident, midi_name, name_midi, validate

SCALES = {"major": [0, 2, 4, 5, 7, 9, 11], "minor": [0, 2, 3, 5, 7, 8, 10]}
VOICES = {"chisei": ("知声", 55, 74), "chis-a": ("Chis-A", 53, 74)}   # 公式の推奨音域(docs/chisa.md)
STEP = 2            # 2度以内(半音)
BIG_LEAP = 8        # 5度より大きい跳躍(半音)
STEP_RATIO = 0.6
RANGE = 12          # 1オクターブ
REST = 0.5          # この拍数以上の空きを、休み(フレーズの区切り)とみなす
FAST = 0.25         # 16分
BREATH_BARS = 4
MAX_SAME = 3        # 同じ形のくり返し


def pick_track(project: dict, track: str | None) -> dict:
    """調べるトラック。指定がなければ、ミュートしていないメロディのトラックが1本のときだけ選ぶ。"""
    if track:
        for t in project["tracks"]:
            if t["id"] == track and "notes" in t:
                return t
        raise ValueError(f"音程のあるトラックがありません: {track}")
    found = [t for t in project["tracks"] if t["kind"] == "melody" and not t.get("mute")]
    if not found:
        raise ValueError("ミュートしていないメロディのトラックがありません")
    if len(found) > 1:
        raise ValueError("メロディのトラックを --track で指定してください: " + " ".join(t["id"] for t in found))
    return found[0]


def line_of(notes: list) -> list[tuple[float, int, float]]:
    """(位置, MIDI, 長さ)の一本の線。同じ位置の重音は、一番上を採る。"""
    top: dict[float, tuple[float, int, float]] = {}
    for n in notes:
        item = (n[0], name_midi(n[1]), n[2])
        if n[0] not in top or item[1] > top[n[0]][1]:
            top[n[0]] = item
    return [top[b] for b in sorted(top)]


def phrases_of(line: list) -> list[list]:
    out: list[list] = []
    for note in line:
        if out and note[0] - (out[-1][-1][0] + out[-1][-1][2]) < REST:
            out[-1].append(note)
        else:
            out.append([note])
    return out


def chord_pcs(project: dict, beat: float) -> set[int]:
    """その時点の和音の音(0〜11)。鳴っている和音トラックが3音以上あればそれ、なければ prog。"""
    sounding = {
        name_midi(n[1]) % 12
        for t in project["tracks"] if t["kind"] == "chord" and not t.get("mute")
        for n in t["notes"] if n[0] <= beat < n[0] + n[2]
    }
    if len(sounding) >= 3:
        return sounding
    bar = int(beat // project["meter"])
    chord = project["prog"][bar] if bar < len(project["prog"]) else None
    if not chord:
        return set()
    return {(ROOTS.index(chord[0]) + i) % 12 for i in CHORD_TYPES[chord[1]]}


def degree(midi: int, root: int, scale: list[int]) -> float:
    """音階の上の位置。音階の外の音は、下の音との中間(+0.5)。"""
    octave, pc = divmod(midi - root, 12)
    if pc in scale:
        return octave * 7 + scale.index(pc)
    return octave * 7 + max(i for i, s in enumerate(scale) if s < pc) + 0.5


def same_shape_runs(line: list, project: dict, bars: int) -> list[tuple[int, int]]:
    """bars 小節ごとに区切って、同じ形(位置と音階上の上がり下がり)が続く所を (開始小節, 回数) で返す。"""
    unit = bars * project["meter"]
    root = ROOTS.index(project["key"]["root"])
    scale = SCALES[project["key"]["scale"]]
    shapes = []
    for k in range(int(project["bars"] * project["meter"] // unit)):
        notes = [n for n in line if k * unit <= n[0] < (k + 1) * unit]
        first = degree(notes[0][1], root, scale) if notes else 0
        shapes.append(tuple((n[0] - k * unit, degree(n[1], root, scale) - first) for n in notes))
    runs, start = [], 0
    for k in range(1, len(shapes) + 1):
        if k == len(shapes) or shapes[k] != shapes[start]:
            if k - start > MAX_SAME and len(shapes[start]) >= 2:
                runs.append((start * bars + 1, k - start))
            start = k
    return runs


def check(project: dict, track: str | None = None, voice: str | None = None) -> tuple[list[str], list[str]]:
    """(数値の報告, 警告)。project は daw_codegen.validate を通したもの。"""
    t = pick_track(project, track)
    line = line_of(t["notes"])
    if len(line) < 2:
        raise ValueError(f"{t['id']}: 音が2つ以上必要です")
    meter = project["meter"]
    at = lambda beat: f"{int(beat // meter) + 1}小節目の{beat % meter + 1:g}拍目"  # noqa: E731
    phrases = phrases_of(line)
    warns: list[str] = []

    moves = [abs(b[1] - a[1]) for p in phrases for a, b in zip(p, p[1:], strict=False)]
    ratio = sum(m <= STEP for m in moves) / len(moves) if moves else 1.0
    if ratio < STEP_RATIO:
        warns.append(f"2度以内の移動が {ratio:.0%}(目安 {STEP_RATIO:.0%} 以上)")

    for p in phrases:
        big = [i for i in range(len(p) - 1) if abs(p[i + 1][1] - p[i][1]) >= BIG_LEAP]
        if len(big) > 1:
            warns.append(f"{at(p[0][0])}からのフレーズ: 5度より大きい跳躍が {len(big)} 回(目安 1回まで)")
        for i in big:
            if i + 2 >= len(p):
                continue
            jump, back = p[i + 1][1] - p[i][1], p[i + 2][1] - p[i + 1][1]
            if back * jump >= 0 or abs(back) > STEP:
                warns.append(f"{at(p[i + 1][0])}: 大きく跳んだ後に、反対方向へ2度で戻っていない")

    lo, hi = min(n[1] for n in line), max(n[1] for n in line)
    if hi - lo > RANGE:
        warns.append(f"音域が {hi - lo} 半音(目安 {RANGE} 以内)")
    if voice:
        label, vlo, vhi = VOICES[voice]
        if lo < vlo or hi > vhi:
            warns.append(f"{label}の推奨音域 {midi_name(vlo)}〜{midi_name(vhi)} の外の音がある")

    longest = max(p[-1][0] + p[-1][2] - p[0][0] for p in phrases)
    if longest > BREATH_BARS * meter:
        warns.append(f"休みなしで {longest / meter:g} 小節続く(目安 {BREATH_BARS} 小節まで)")

    for a, b in zip(line, line[1:], strict=False):
        if b[0] - a[0] <= FAST and abs(b[1] - a[1]) > STEP:
            warns.append(f"{at(b[0])}: 16分の中で {abs(b[1] - a[1])} 半音動く")

    for p in phrases:
        for i, (beat, midi, _) in enumerate(p):
            if beat % meter not in (0, meter // 2):
                continue
            pcs = chord_pcs(project, beat)
            if not pcs or midi % 12 in pcs:
                continue
            nxt = p[i + 1] if i + 1 < len(p) else None
            if nxt and 0 < abs(nxt[1] - midi) <= STEP and nxt[1] % 12 in chord_pcs(project, nxt[0]):
                continue
            warns.append(f"{at(beat)}: 強い拍の {midi_name(midi)} が和音の外で、直後に解決しない")

    tops = [n for n in line if n[1] == hi]
    if len(tops) > 1 and line[-1][0] - line[0][0] > BREATH_BARS * meter:
        warns.append(f"頂点の {midi_name(hi)} が {len(tops)} 回(目安 1回)")

    for bars in (1, 2):
        for start, count in same_shape_runs(line, project, bars):
            warns.append(f"{start}小節目から、{bars}小節の同じ形が {count} 回続く(目安 {MAX_SAME} 回まで)")

    report = [
        f"{t['id']}: {len(line)}音 / {len(phrases)}フレーズ",
        f"2度以内の移動: {ratio:.0%} / 最大の跳躍: {max(moves, default=0)} 半音",
        f"音域: {midi_name(lo)}〜{midi_name(hi)}({hi - lo} 半音)",
        f"休みなしの最長: {longest / meter:g} 小節",
    ]
    return report, warns


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("name", help="曲の名前(work/daw/<名前>.json)")
    ap.add_argument("--track", help="調べるトラックの id(省略: ミュートしていないメロディが1本のとき)")
    ap.add_argument("--voice", choices=sorted(VOICES), help="歌う声(推奨音域を確かめる)")
    args = ap.parse_args(argv)
    src = WORK / "daw" / f"{ident(args.name, 'song')}.json"
    try:
        project = validate(json.loads(src.read_text(encoding="utf-8")))
        report, warns = check(project, args.track, args.voice)
    except (OSError, ValueError) as e:  # JSONDecodeError は ValueError
        print(f"誤り {src.name}: {e}", file=sys.stderr)
        return 2
    print("\n".join(report))
    for w in warns:
        print(f"警告 {w}")
    if not warns:
        print("OK   目安から外れた所はありません")
    return 1 if warns else 0


if __name__ == "__main__":
    sys.exit(main())
