#!/usr/bin/env python3
"""曲の amp と pan を、録音して測った音量から合わせる。

  auto_mix.py <曲> --out <新しい曲名>   測って、合わせた曲を新しい名前で書く(元の曲は変えない)
  auto_mix.py <曲> --check              測って、目標との差を出すだけ(何も書き換えない)
  auto_mix.py <曲> --dry-run            録音せず、どこを測るかだけ出す
  --only ID,ID                          基準のキックと指定したトラックだけを測り、指定した分だけ合わせる

1. トラックを 1 本ずつ順に鳴らすコードを作り、まとめて 1 回だけ録音する(スピーカーから音が鳴る)。
   各トラックは、音がいちばん多い区間を使う。エフェクトは外して、音源そのものを測る
2. トラックごとの音量(LUFS)とピーク(dBFS)を測る
3. 役割(キック・ベース・主旋律など)ごとの目標(キックとの差 dB)に合う amp と、役割ごとの pan を出す
役割の推定が違うときは --role id=役割 で指定する。聴こえ方の良し悪しは判定できないので、最後は聴いて決める。
"""

from __future__ import annotations

import argparse
import copy
import json
import math
import os
import re
import subprocess
import sys

import daw_codegen as g

# 役割: (キックとの音量差 dB, pan)。pan が複数あるものは、同じ役割の 2 本目以降で順に使う
ROLES: dict[str, tuple[float, tuple[float, ...]]] = {
    "kick": (0, (0,)),
    "snare": (-1, (0,)),
    "hat": (-12, (0.2,)),
    "cymbal": (-10, (-0.2,)),
    "fx": (-10, (0,)),
    "bass": (-3, (0,)),
    "sub": (-6, (0,)),
    "lead": (-4, (0.15,)),
    "melody": (-8, (-0.25, 0.35)),
    "arp": (-12, (-0.45, 0.45)),
    "pad": (-13, (0,)),
}
SILENT = -60.0  # これより小さい測定値は、鳴っていないとみなす
MAX_BARS = 128


def role_of(t: dict, has_lead: bool) -> str:
    """トラックの種類・音色・名前から役割を推定する。"""
    name = str(t["voice"].get("name", "")).split("/")[-1].lower()
    tid = t["id"].lower()
    if t["kind"] == "drum":
        if name == "noise_eq":   # 自作の音色は、名前から役割が分からないので id で見る
            return next((r for r in ("kick", "snare", "hat", "cymbal") if r in tid), "fx")
        if name.startswith("rev_"):
            return "fx"
        if name.startswith("bd_") or "kick" in tid:
            return "kick"
        if name.startswith("sn_") or "snare" in name or "snare" == tid:
            return "snare"
        if name.startswith("hat_") or "cymbal_closed" in name or tid == "hat":
            return "hat"
        if re.search(r"cymbal|splash", name):
            return "cymbal"
        return "fx"
    if "noise" in name and name != "noise_eq":
        return "fx"
    if t["kind"] == "bass":
        return "sub" if name == "sine" else "bass"
    notes = t.get("notes") or []
    if t["kind"] == "chord":
        mean = sum(n[2] for n in notes) / len(notes) if notes else 0
        return "pad" if mean >= 2 else "arp"
    return "melody" if has_lead else "lead"


def assign_roles(tracks: list[dict], override: dict[str, str] | None = None) -> dict[str, str]:
    """音を持つトラックの id → 役割。主旋律(lead)は、melody のうち音が最も多い 1 本。"""
    override = override or {}
    melodies = [t for t in tracks if t["kind"] == "melody" and role_of(t, True) != "fx"]
    lead = max(melodies, key=lambda t: len(t.get("notes") or []))["id"] if melodies else None
    return {t["id"]: override.get(t["id"]) or role_of(t, t["id"] != lead) for t in tracks}


def events(t: dict) -> list:
    return (t.get("hits") if t["kind"] == "drum" else t.get("notes")) or []


def playable(proj: dict) -> list[dict]:
    """測る対象。エフェクト・ミュート・音のないトラックは除く。キックを先頭にする(録音の頭を合わせるため)。"""
    ts = [t for t in proj["tracks"] if t["kind"] != "fx" and not t.get("mute") and events(t)]
    return sorted(ts, key=lambda t: not (t["kind"] == "drum" and str(t["voice"]["name"]).startswith("bd_")))


def busiest_window(t: dict, bars: int, slot: int, meter: int) -> int:
    """slot 小節の中で、音がいちばん多く始まる区間の先頭(小節。0 始まり)。同数なら前のほう。"""
    starts = range(0, max(bars - slot, 0) + 1)
    return max(starts, key=lambda b: (sum(b * meter <= e[0] < (b + slot) * meter for e in events(t)), -b))


def only_tracks(proj: dict, ids: list[str]) -> dict:
    """基準のキックと指定のトラックだけを残した曲。"""
    keep = [t for t in playable(proj) if t["id"] in ids or (t["kind"] == "drum" and str(t["voice"]["name"]).startswith("bd_"))]
    if missing := set(ids) - {t["id"] for t in keep}:
        raise ValueError(f"測れるトラックがありません: {', '.join(sorted(missing))}")
    return {**proj, "tracks": keep}


def build_probe(proj: dict, slot: int) -> tuple[dict, list[dict]]:
    """トラックを 1 本ずつ順に鳴らす曲を作る。1 本は slot 小節 + 休み 1 小節。戻り値は (曲, 区間の一覧)。"""
    meter = proj.get("meter", 4)
    ts = playable(proj)
    total = len(ts) * (slot + 1)
    if total > MAX_BARS:
        raise ValueError(f"測る区間が {total} 小節になり、上限の {MAX_BARS} を超えます(--slot-bars を小さくする)")
    tracks, slots = [], []
    for i, t in enumerate(ts):
        first = busiest_window(t, proj["bars"], slot, meter)
        lo, offset = first * meter, i * (slot + 1) * meter
        picked = [[e[0] - lo + offset, *e[1:]] for e in events(t) if lo <= e[0] < lo + slot * meter]
        c = copy.deepcopy(t)
        c.pop("solo", None)
        c["hits" if t["kind"] == "drum" else "notes"] = picked
        tracks.append(c)
        slots.append({"id": t["id"], "bar": first, "start": offset, "first": picked[0][0]})
    probe = {"name": "mix_probe", "bpm": proj["bpm"], "bars": total, "meter": meter, "key": proj.get("key"),
             "prog": [None] * total, "tracks": tracks}
    return probe, slots


def propose(measured: dict[str, dict], amps: dict[str, float], roles: dict[str, str]) -> tuple[dict, float]:
    """測定値から amp と pan を出す。基準はキックの今の音量。amp の上限を超える分は、全体を下げて揃える。
    戻り値は ({id: {amp, pan, gain}}, 全体を下げた dB)。鳴っていないトラックは含めない。"""
    kicks = [i for i, r in roles.items() if r == "kick" and measured.get(i, {}).get("lufs", -99) > SILENT]
    if not kicks:
        raise ValueError("基準にするキックが測れませんでした")
    ref = measured[kicks[0]]["lufs"]
    out: dict[str, dict] = {}
    used: dict[str, int] = {}
    for i, m in measured.items():
        if m["lufs"] <= SILENT:
            continue
        offset, pans = ROLES[roles[i]]
        n = used.get(roles[i], 0)
        used[roles[i]] = n + 1
        gain = ref + offset - m["lufs"]
        out[i] = {"amp": amps[i] * 10 ** (gain / 20), "pan": pans[n % len(pans)], "gain": gain}
    over = max((v["amp"] / g.AMP_MAX for v in out.values()), default=0)
    trim = 0.0
    if over > 1:
        trim = 20 * math.log10(over)
        for v in out.values():
            v["amp"] /= over
    for v in out.values():
        v["amp"] = round(v["amp"], 3)
    return out, trim


def loudness(wav: str, start: float, seconds: float) -> dict:
    """区間の音量(LUFS。無音は除いて平均)とサンプルのピーク(dBFS)。"""
    r = subprocess.run(["ffmpeg", "-nostats", "-ss", f"{start:.3f}", "-t", f"{seconds:.3f}", "-i", wav,
                        "-af", "ebur128=peak=sample", "-f", "null", "-"], capture_output=True, text=True)
    summary = r.stderr.split("Summary:")[-1]
    lufs = re.search(r"I:\s+(-?[\d.]+) LUFS", summary)
    peak = re.search(r"Peak:\s+(-?[\d.]+|-inf) dBFS", summary)
    if not lufs:
        raise ValueError("音量を測れませんでした:\n" + r.stderr[-400:])
    return {"lufs": float(lufs[1]), "peak": -99.0 if not peak or peak[1] == "-inf" else float(peak[1])}


def onset(wav: str) -> float:
    """最初に音が出る位置(秒)。録音の頭の無音の長さ。"""
    r = subprocess.run(["ffmpeg", "-nostats", "-i", wav, "-af", "silencedetect=noise=-50dB:d=0.02", "-f", "null", "-"],
                       capture_output=True, text=True)
    start = re.search(r"silence_start: (-?[\d.]+)", r.stderr)
    end = re.search(r"silence_end: (-?[\d.]+)", r.stderr)
    return float(end[1]) if start and end and float(start[1]) <= 0.01 else 0.0


def record(name: str, code: str, seconds: float) -> str:
    """live_render.py で録音して、wav のパスを返す。"""
    work = g.ROOT / "work"
    (work / "renders").mkdir(exist_ok=True)
    (work / "renders" / f"{name}.rb").write_text(code, encoding="utf-8")
    r = subprocess.run([sys.executable, str(g.ROOT / "scripts" / "live_render.py"), f"renders/{name}.rb",
                        "--seconds", f"{seconds:.0f}", "--name", name],
                       capture_output=True, text=True, env={**os.environ, "SONIC_PI_SCHED_AHEAD": "0.5"})
    m = re.search(r"できました: (\S+\.wav)", r.stdout)
    if not m:
        sys.exit("[エラー] 録音に失敗しました:\n" + (r.stdout + r.stderr)[-1500:])
    return str(g.ROOT / m[1])


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("song")
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument("--out", help="合わせた曲を書く新しい曲名(既存は上書きしない)")
    mode.add_argument("--check", action="store_true", help="目標との差を出すだけ")
    mode.add_argument("--dry-run", action="store_true", help="録音せず、測る区間を出す")
    ap.add_argument("--slot-bars", type=int, default=4, help="1 トラックを測る小節数(既定 4)")
    ap.add_argument("--only", help="キックのほかに測るトラック id(カンマ区切り)")
    ap.add_argument("--role", action="append", default=[], metavar="ID=役割", help=f"役割の指定({' / '.join(ROLES)})")
    a = ap.parse_args()

    daw = g.ROOT / "work" / "daw"
    proj = json.loads((daw / f"{a.song}.json").read_text(encoding="utf-8"))
    if a.out and (not re.fullmatch(r"[A-Za-z0-9_-]+", a.out) or (daw / f"{a.out}.json").exists()):
        sys.exit(f"[エラー] --out は、まだない英数字の曲名にする: {a.out}")
    override = dict(r.split("=", 1) for r in a.role)
    if bad := [r for r in override.values() if r not in ROLES]:
        sys.exit(f"[エラー] 役割がありません: {', '.join(bad)}")

    ids = a.only.split(",") if a.only else None
    part = only_tracks(proj, ids) if ids else proj
    probe, slots = build_probe(part, a.slot_bars)
    tracks = playable(part)
    roles = assign_roles(tracks, override)
    spb = 60 / proj["bpm"]
    seconds = probe["bars"] * probe["meter"] * spb
    print(f"{len(slots)} トラックを {seconds:.0f} 秒で測ります")
    if a.dry_run:
        for s in slots:
            print(f"  {s['id']:12} 役割 {roles[s['id']]:7} {s['bar'] + 1}〜{s['bar'] + a.slot_bars} 小節")
        return

    print("録音します。スピーカーから音が鳴ります…", flush=True)
    wav = record(f"{a.song}_probe", g.generate(g.validate(probe)), seconds + 2)
    t0 = onset(wav) - slots[0]["first"] * spb
    # 区間の後ろに休みの 1 小節があるので、余韻を半小節ぶん足して測る
    measured = {s["id"]: loudness(wav, max(t0 + s["start"] * spb, 0), (a.slot_bars + 0.5) * probe["meter"] * spb) for s in slots}
    amps = {t["id"]: float(t["voice"].get("amp", 1)) for t in tracks}
    plan, trim = propose(measured, amps, roles)
    ref = next(measured[i]["lufs"] for i, r in roles.items() if r == "kick" and i in plan)

    print(f"\n{'track':12} {'役割':7} {'LUFS':>6} {'peak':>6} {'目標差':>6} {'amp':>16} {'pan':>12}")
    for t in tracks:
        i, m = t["id"], measured[t["id"]]
        if i not in plan:
            print(f"{i:12} {roles[i]:7} 鳴っていない(変えない)")
            continue
        p = plan[i]
        warn = "  ← 測定時に音が上限付近(値が不正確な可能性)" if m["peak"] >= -1 else ""
        off = m["lufs"] - ref - ROLES[roles[i]][0]
        print(f"{i:12} {roles[i]:7} {m['lufs']:6.1f} {m['peak']:6.1f} {off:+6.1f} "
              f"{amps[i]:7.3f}→{p['amp']:7.3f} {float(t['voice'].get('pan', 0)):+5.2f}→{p['pan']:+5.2f}{warn}")
    if trim:
        print(f"amp の上限({g.AMP_MAX:g})を超えるので、全体を {trim:.1f} dB 下げました")
    if a.check:
        return
    new = copy.deepcopy(proj)
    new["name"] = a.out
    for t in new["tracks"]:
        if t["id"] in plan and (ids is None or t["id"] in ids):
            t["voice"]["amp"], t["voice"]["pan"] = plan[t["id"]]["amp"], plan[t["id"]]["pan"]
    (daw / f"{a.out}.json").write_text(json.dumps(new, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\n書きました: work/daw/{a.out}.json(元の work/daw/{a.song}.json は変えていません)")


if __name__ == "__main__":
    main()
