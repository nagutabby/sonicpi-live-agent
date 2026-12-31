"""ホワイトノイズを EQ で削って音を作る(DAW の音色 noise_eq)。書き方は docs/noise-eq.md。

  bands  抽出(並列)。帯域(バンドパス)をいくつか取り出して足す。空なら、ノイズ全体がそのまま次へ進む
         freq は、音程つきのトラックでは鳴らす音の周波数の倍率(1 = その音、2 = 1 オクターブ上)、ドラムでは Hz
  eq     仕上げ(直列)。上から順にかける。freq は Hz
  decay  ドラムだけ。音が消えるまで(-60dB)の秒数

フィルタは RBJ の双2次式(ブラウザの BiquadFilterNode と同じ式)。画面の試聴と曲線は web/src/lib/noise.ts。
作った音は work/noise/ に wav で置く(中身が同じなら作り直さない。消しても、次の書き出しで作り直す)。
"""

from __future__ import annotations

import hashlib
import json
import math
import wave

import numpy as np
from common import ROOT

NAME = "noise_eq"
DIR = ROOT / "work" / "noise"
SR = 48000
VERSION = 1          # 音の作り方を変えたら上げる(古いキャッシュを使わない)
MAX_BANDS = 8
MAX_EQ = 8
MAX_SECONDS = 60
EQ_TYPES = {"lowpass": "ローパス", "highpass": "ハイパス", "peak": "ピーク", "lowshelf": "ローシェルフ",
            "highshelf": "ハイシェルフ", "notch": "ノッチ"}
LIMITS = {"mult": [0.25, 32], "hz": [20, 20000], "q": [0.1, 200], "gain": [-36, 24], "decay": [0.01, 4]}
DEFAULTS = {
    "tone": {"bands": [{"freq": 1, "q": 40, "gain": 0}, {"freq": 2, "q": 40, "gain": -8}, {"freq": 3, "q": 40, "gain": -14}],
             "eq": []},
    "drum": {"bands": [], "eq": [{"type": "highpass", "freq": 7000, "q": 0.7, "gain": 0}], "decay": 0.08},
}


def _num(v, key: str, default: float) -> float:
    lo, hi = LIMITS[key]
    try:
        f = float(v)
    except (TypeError, ValueError):
        return default
    if not math.isfinite(f):
        return default
    return round(min(max(f, lo), hi), 3)


def _rows(raw, key: str, limit: int) -> list:
    if not isinstance(raw, list) or not all(isinstance(x, dict) for x in raw):
        raise ValueError(f"noise_eq の {key} は [{{…}}, …] の形で書いてください")
    return raw[:limit]


def normalize(voice: dict, drum: bool) -> dict:
    """voice の bands / eq / decay を検証して正規化する。書いていないものは既定の音(空のリストは、空のまま)。"""
    default = DEFAULTS["drum" if drum else "tone"]
    unit = "hz" if drum else "mult"
    bands = [{"freq": _num(b.get("freq"), unit, 1000 if drum else 1), "q": _num(b.get("q"), "q", 10),
              "gain": _num(b.get("gain"), "gain", 0)}
             for b in _rows(voice.get("bands", default["bands"]), "bands", MAX_BANDS)]
    eq = []
    for f in _rows(voice.get("eq", default["eq"]), "eq", MAX_EQ):
        if f.get("type") not in EQ_TYPES:
            raise ValueError(f"noise_eq の EQ の種類が不正です: {f.get('type')}({' '.join(EQ_TYPES)})")
        eq.append({"type": f["type"], "freq": _num(f.get("freq"), "hz", 1000), "q": _num(f.get("q"), "q", 0.7),
                   "gain": _num(f.get("gain"), "gain", 0)})
    out = {"bands": bands, "eq": eq}
    if drum:
        out["decay"] = _num(voice.get("decay"), "decay", default["decay"])
    return out


def biquad(kind: str, f0: float, q: float, gain: float, z: np.ndarray) -> np.ndarray:
    """双2次フィルタの周波数応答。z = exp(-jω)。kind は EQ_TYPES か bandpass(中心が 0dB)。"""
    w = 2 * math.pi * min(f0, SR * 0.49) / SR
    cos, sin = math.cos(w), math.sin(w)
    alpha = sin / (2 * q)
    a = 10 ** (gain / 40)
    if kind == "bandpass":
        num, den = (alpha, 0, -alpha), (1 + alpha, -2 * cos, 1 - alpha)
    elif kind == "lowpass":
        num, den = ((1 - cos) / 2, 1 - cos, (1 - cos) / 2), (1 + alpha, -2 * cos, 1 - alpha)
    elif kind == "highpass":
        num, den = ((1 + cos) / 2, -(1 + cos), (1 + cos) / 2), (1 + alpha, -2 * cos, 1 - alpha)
    elif kind == "notch":
        num, den = (1, -2 * cos, 1), (1 + alpha, -2 * cos, 1 - alpha)
    elif kind == "peak":
        num, den = (1 + alpha * a, -2 * cos, 1 - alpha * a), (1 + alpha / a, -2 * cos, 1 - alpha / a)
    else:   # shelf(傾き S = 1。q は使わない)
        s = 2 * math.sqrt(a) * sin / math.sqrt(2)
        sign = 1 if kind == "lowshelf" else -1
        num = (a * ((a + 1) - sign * (a - 1) * cos + s), sign * 2 * a * ((a - 1) - sign * (a + 1) * cos),
               a * ((a + 1) - sign * (a - 1) * cos - s))
        den = ((a + 1) + sign * (a - 1) * cos + s, -sign * 2 * ((a - 1) + sign * (a + 1) * cos),
               (a + 1) + sign * (a - 1) * cos - s)
    z2 = z * z
    return (num[0] + num[1] * z + num[2] * z2) / (den[0] + den[1] * z + den[2] * z2)


def response(params: dict, base_hz: float | None, freqs: np.ndarray) -> np.ndarray:
    """抽出(並列の和)と仕上げ(直列の積)を合わせた周波数応答。base_hz は鳴らす音の周波数(ドラムは None)。"""
    z = np.exp(-2j * math.pi * freqs / SR)
    if params["bands"]:
        h = np.zeros(len(freqs), dtype=complex)
        for b in params["bands"]:
            f0 = b["freq"] * (base_hz or 1)
            if f0 < SR * 0.49:   # 再生できない高さの帯域は足さない
                h += 10 ** (b["gain"] / 20) * biquad("bandpass", f0, b["q"], 0, z)
    else:
        h = np.ones(len(freqs), dtype=complex)
    for f in params["eq"]:
        h *= biquad(f["type"], f["freq"], f["q"], f["gain"], z)
    return h


def synthesize(params: dict, midi: int | None, seconds: float) -> np.ndarray:
    """ノイズを EQ に通した波形(-1〜1)。midi が None ならドラム(長さは decay で決まる)。同じ指定なら同じ波形。"""
    drum = midi is None
    n = max(int(round((params["decay"] if drum else seconds) * SR)), 2)
    seed = int(_key(params, midi, n)[:8], 16)
    noise = np.random.default_rng(seed).uniform(-1, 1, n)
    base = None if drum else 440 * 2 ** ((midi - 69) / 12)
    y = np.fft.irfft(np.fft.rfft(noise) * response(params, base, np.fft.rfftfreq(n, 1 / SR)), n)
    if drum:
        t = np.arange(n) / SR
        y *= 10 ** (-3 * t / params["decay"]) * np.minimum(t / 0.001, 1)
    peak = float(np.max(np.abs(y)))
    if peak < 1e-6:   # EQ で全部削れた(持ち上げると、計算の誤差だけが鳴る)
        return np.zeros(n)
    # EQ の形を変えても大きさが揃うように、ドラムはピーク、音程つきは平均の大きさ(RMS)を合わせる。大きさは amp で決める
    gain = 0.9 / peak if drum else min(0.2 / float(np.sqrt(np.mean(y * y))), 0.95 / peak)
    return y * gain


def _key(params: dict, midi: int | None, n: int) -> str:
    return hashlib.sha1(json.dumps([VERSION, params, midi, n], sort_keys=True).encode()).hexdigest()[:16]


def render(params: dict, midi: int | None = None, seconds: float = 0) -> str:
    """synthesize の結果を wav にして、その絶対パスを返す。あれば作り直さない。"""
    seconds = min(max(seconds, 0), MAX_SECONDS)
    n = max(int(round((params["decay"] if midi is None else seconds) * SR)), 2)
    path = DIR / f"{_key(params, midi, n)}.wav"
    if not path.is_file():
        data = (synthesize(params, midi, seconds) * 32767).astype("<i2").tobytes()
        DIR.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        with wave.open(str(tmp), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes(data)
        tmp.replace(path)   # 書きかけの wav を Sonic Pi に読ませない
    return str(path)
