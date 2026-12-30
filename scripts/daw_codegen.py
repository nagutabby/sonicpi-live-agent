"""DAW 風 GUI のプロジェクト(JSON)を、Sonic Pi のコードに変換する。標準ライブラリのみ。

プロジェクトは work/daw/<名前>.json。トラックの種類:
  drum   サンプルをグリッドで鳴らす(kick・snare・hat など)
  bass / chord / melody  シンセ。ピアノロールの音([拍の位置, 音名, 長さ(拍)])を鳴らす(役割の違いは音色・音域だけ)
  (古い形式の bass / chord = グリッド + コード進行 は、読み込むとき音程つきの音に直す)
  fx     エフェクト。ほかのトラック(targets。空なら全トラック)の live_loop を with_fx で包む。
         sidechain だけは、グリッド(steps)の X の位置で、対象の音量を一瞬下げて戻す(キックに合わせて息をする)
コード進行は、ピアノロールにコードトーンを見せるガイド。音そのものは持たない。
GUI から来る値はすべて検証して(名前・音名・コード種類・数値の範囲)、検証を通ったものだけをコードに書く。
"""

from __future__ import annotations

import json
import math
import re

from common import ROOT

CHORD_TYPES = {  # 名前 -> 音程(半音)。GUI の試聴とコード選びに使う。名前は Sonic Pi の chord の名前
    "major": [0, 4, 7], "minor": [0, 3, 7], "major7": [0, 4, 7, 11], "minor7": [0, 3, 7, 10],
    "dom7": [0, 4, 7, 10], "sus2": [0, 2, 7], "sus4": [0, 5, 7], "diminished": [0, 3, 6],
    "m9": [0, 3, 7, 10, 14], "major9": [0, 4, 7, 11, 14], "add9": [0, 4, 7, 14],
}
KINDS = ("drum", "bass", "chord", "melody", "fx")
# エフェクト: 名前 -> (ラベル, 説明, mix の既定値, {パラメータ: (ラベル, 最小, 最大, 既定)})。Sonic Pi の with_fx の名前と引数に対応
FX_INFO = {
    "reverb": ("リバーブ", "残響で奥行きと広がりを足す", 0.4, {"room": ("部屋の広さ", 0, 1, 0.6), "damp": ("高域の吸収", 0, 1, 0.5)}),
    "echo": ("エコー", "やまびこのように音を繰り返す", 0.4, {"phase": ("間隔(拍)", 0.125, 2, 0.375), "decay": ("消えるまで(拍)", 0.5, 8, 2)}),
    "distortion": ("ディストーション", "音を歪ませて太く、荒くする", 0.5, {"distort": ("歪み量", 0, 0.99, 0.5)}),
    "lpf": ("ローパス", "高域を削って、こもった音にする", 1, {"cutoff": ("カットオフ", 30, 130, 80)}),
    "hpf": ("ハイパス", "低域を削って、薄く軽い音にする", 1, {"cutoff": ("カットオフ", 30, 130, 50)}),
    "flanger": ("フランジャー", "ジェット機のようなうねりを足す", 0.5, {"depth": ("深さ", 0, 15, 5), "decay": ("余韻(拍)", 0, 8, 2)}),
    "tremolo": ("トレモロ", "音量を細かく揺らす", 1, {"phase": ("周期(拍)", 0.125, 2, 0.5), "depth": ("深さ", 0, 1, 0.5)}),
    "slicer": ("スライサー", "音を刻んで断続的に切る", 1, {"phase": ("周期(拍)", 0.125, 1, 0.25), "pulse_width": ("音が鳴る割合", 0.1, 0.9, 0.5)}),
    "wobble": ("ワブル", "フィルターを往復させて、うねらせる", 1, {"phase": ("周期(拍)", 0.25, 4, 1), "cutoff_min": ("最小カットオフ", 30, 100, 60), "cutoff_max": ("最大カットオフ", 60, 130, 110)}),
    "bitcrusher": ("ビットクラッシャー", "解像度を落として、ざらざらしたデジタル音にする", 0.6, {"bits": ("ビット数", 4, 16, 8), "sample_rate": ("サンプルレート", 1000, 44100, 8000)}),
    "vowel": ("フォルマント(母音)", "声の母音の響き(フォルマント)を作り、声らしくする", 1, {"vowel_sound": ("母音(1あ 2え 3い 4お 5う)", 1, 5, 4), "voice": ("声の種類(0〜4 高い→低い)", 0, 4, 4)}),
    "eq": ("EQ(帯域ごとの音量)", "低・中・高の帯域を持ち上げたり削ったりする。強さは 1 が +15dB、-1 が -15dB", 1, {
        "low_shelf": ("最低域の強さ", -1, 1, 0), "low_shelf_note": ("最低域の境目(音の番号)", 20, 130, 43),
        "low": ("低域の強さ", -1, 1, 0), "low_note": ("低域の中心", 20, 130, 59),
        "mid": ("中域の強さ", -1, 1, 0), "mid_note": ("中域の中心", 20, 130, 83),
        "high": ("高域の強さ", -1, 1, 0), "high_note": ("高域の中心", 20, 130, 105),
        "high_shelf": ("最高域の強さ", -1, 1, 0), "high_shelf_note": ("最高域の境目", 20, 130, 114)}),
    "compressor": ("コンプレッサー", "大きい音を抑えて、音量の差を小さくする", 1, {
        "threshold": ("効き始める大きさ", 0, 1, 0.2), "slope_above": ("超えた分の残し方(小さいほど強く抑える)", 0, 1, 0.5),
        "clamp_time": ("抑え始める速さ(拍)", 0.001, 0.5, 0.01), "relax_time": ("戻る速さ(拍)", 0.001, 0.5, 0.1)}),
    "sidechain": ("サイドチェイン", "グリッドの X の位置で対象の音量を下げ、すぐ戻す。キックに合わせて他の音が息をする", 1, {"depth": ("下げる深さ", 0, 1, 0.8), "release": ("戻る時間(拍)", 0.05, 1.5, 0.4)}),
}
AMP_MAX = 32.0      # トラックの amp(音量)の最大。ノートごとのベロシティと掛け合わせる
VEL_DEFAULT = 60    # ベロシティの既定。ノート・hits では、この値のときは省略できる。最終の音量 = amp × ベロシティ ÷ 60(既定の 60 のとき amp そのまま)
VEL_STEP, VEL_MIN, VEL_MAX = 10, 10, 120   # ベロシティは 10 刻み: 10 20 … 120(近い値に丸める)


def quant_vel(x) -> int:
    """ベロシティを 10 刻み(10〜120)の近い値に丸める。"""
    return int(min(max(num(x, 0, 127, VEL_DEFAULT) / VEL_STEP + 0.5, VEL_MIN / VEL_STEP), VEL_MAX / VEL_STEP)) * VEL_STEP




def note_amp(amp, vel) -> float:
    """トラックの amp とノートのベロシティから、Sonic Pi に渡す amp。"""
    return round(amp * vel / VEL_DEFAULT, 3)


def amp_expr(voice: dict) -> str:
    """生成コード中の amp の式。vel はノートのベロシティ(Sonic Pi 側の変数)。"""
    return f"{voice['amp']:g} * vel / {VEL_DEFAULT:g}.0"


LEGACY_LEVELS = "123456789abcdefghijklmnopqrstuvwxyz"   # 古い形式(ドラムの steps の文字 35 段階)。読み込み時にベロシティの整数へ直すだけ


def legacy_level_vel(ch: str) -> int:
    return round((LEGACY_LEVELS.index(ch) + 1) * 127 / len(LEGACY_LEVELS))


MAX_NOTES = 4096   # 1 トラックの音の最大数(超えた分は末尾から捨てられる)
MAX_TRACKS = 40   # トラックの最大数(超えた分は末尾から捨てられる)
MAX_BARS = 128   # 曲の最大小節数
MAX_SHELF = 32   # メロディ採掘の棚に置ける断片の数
INT_PARAMS = {"bits", "sample_rate", "vowel_sound", "voice"}
ENVS = ("pluck", "stab", "pad", "swell")
PITCH = re.compile(r"^([a-g])([sb]?)(-?\d)$")
ROOTS = ("c", "cs", "d", "eb", "e", "f", "fs", "g", "ab", "a", "bb", "b")
GRID = re.compile(r"^[xXo1-9a-z.\-]+$")
HELPERS = ROOT / "docs" / "live-grid.rb"
CATALOG = ROOT / "config" / "sonicpi_catalog.json"


# 音色の選択画面用: シンセの分類と一言説明(Sonic Pi 内蔵のシンセ名 -> [分類, 説明])
SYNTH_INFO = {
    "sine": ["基本の音", "純粋なサイン波。丸くて澄んだ音。サブベースやパッドの土台"],
    "saw": ["基本の音", "ノコギリ波。明るくて倍音が多い。リード・ベースの定番"],
    "square": ["基本の音", "矩形波。ファミコンのような中空の音"],
    "tri": ["基本の音", "三角波。サインより少し明るい、やわらかい音"],
    "pulse": ["基本の音", "パルス波。細い鼻にかかった音"],
    "dsaw": ["基本の音", "2 本のノコギリ波を少しずらして重ねた、厚い音"],
    "dtri": ["基本の音", "2 本の三角波を重ねた、ふわっと厚い音"],
    "dpulse": ["基本の音", "2 本のパルス波を重ねた、うねる音"],
    "supersaw": ["基本の音", "ノコギリ波をたくさん重ねた、幅広くきらびやかな音。Future Bass のコード向き"],
    "beep": ["基本の音", "単純なビープ音"],
    "mod_sine": ["基本の音", "サイン波にモジュレーション(揺れ)を付けた音"],
    "mod_saw": ["基本の音", "ノコギリ波にモジュレーションを付けた音"],
    "mod_dsaw": ["基本の音", "厚いノコギリ波にモジュレーションを付けた音"],
    "mod_tri": ["基本の音", "三角波にモジュレーションを付けた音"],
    "mod_pulse": ["基本の音", "パルス波にモジュレーションを付けた音"],
    "mod_fm": ["基本の音", "FM 合成にモジュレーションを付けた音"],
    "mod_beep": ["基本の音", "ビープ音にモジュレーションを付けた音"],
    "bass_foundation": ["ベース", "太く深い低音。ハーモニクスが多めで存在感がある"],
    "bass_highend": ["ベース", "高域の倍音が強いベース。小さいスピーカーでも聞こえる"],
    "subpulse": ["ベース", "丸いサブベース(パルス波ベース)。重く沈む"],
    "chipbass": ["ベース", "ファミコン風の 8bit ベース"],
    "tb303": ["ベース", "アシッドベース(TB-303 風)。cutoff を動かすとうねる"],
    "growl": ["ベース", "うなるようなベース。Dubstep・Phonk 向き"],
    "gabberkick": ["ベース", "ガバキック風の歪んだ低音の打撃"],
    "prophet": ["リード", "Prophet 風のアナログシンセ。温かみのあるリード・コード"],
    "blade": ["リード", "ブレードランナー風の、ゆらぐ哀愁のあるシンセ"],
    "hoover": ["リード", "レイヴの Hoover 音。ずり上がる分厚いリード"],
    "tech_saws": ["リード", "ノコギリ波の重なり。テクノ向けの鋭いリード"],
    "winwood_lead": ["リード", "70 年代風のオルガン系リード"],
    "zawa": ["リード", "ざわざわ揺れる、不思議な質感のリード"],
    "chiplead": ["リード", "ファミコン風の 8bit リード"],
    "rodeo": ["リード", "カントリー風のはじけるリード"],
    "fm": ["リード", "FM 合成。金属的・ベル的な音"],
    "hollow": ["パッド", "中空でかすれた、静かなパッド"],
    "dark_ambience": ["パッド", "暗く広がるアンビエント。リバーブ感がある"],
    "organ_tonewheel": ["パッド", "トーンホイールオルガン。温かく持続する"],
    "piano": ["鍵盤・ベル", "ピアノ。音量は低め(amp 0.2 前後から)に注意。DAW では amp に 0.2 を掛けて鳴らす"],
    "rhodey": ["鍵盤・ベル", "エレクトリックピアノ(Rhodes 風)。まるくて甘い"],
    "kalimba": ["鍵盤・ベル", "カリンバ(親指ピアノ)。素朴でかわいい"],
    "pretty_bell": ["鍵盤・ベル", "きらっとしたベル"],
    "dull_bell": ["鍵盤・ベル", "鈍く落ち着いたベル"],
    "pluck": ["鍵盤・ベル", "撥弦(はじいた弦)。短く立ち上がって減衰する"],
    "noise": ["ノイズ", "ホワイトノイズ。ライザーやスネアの飾りに"],
    "bnoise": ["ノイズ", "ブラウンノイズ。低域が重いノイズ"],
    "cnoise": ["ノイズ", "クリップノイズ。ざらついたノイズ"],
    "gnoise": ["ノイズ", "グレーノイズ。まるいノイズ"],
    "pnoise": ["ノイズ", "ピンクノイズ。自然な風のようなノイズ"],
    "chipnoise": ["ノイズ", "8bit 風のノイズ(ファミコンのドラム音)"],
}
for _n, _d in {"bassdrum": "808 のバスドラ。長くて丸いキック(低い音で鳴らすとサブベースにもなる)", "snare": "808 のスネア", "clap": "808 のクラップ",
               "closed_hihat": "808 のクローズハット", "open_hihat": "808 のオープンハット", "cymbal": "808 のシンバル",
               "rimshot": "808 のリムショット", "claves": "808 のクラベス(木の高い打音)", "cowbell": "808 のカウベル",
               "maracas": "808 のマラカス", "congahi": "808 のコンガ(高)", "congamid": "808 のコンガ(中)", "congalo": "808 のコンガ(低)",
               "tomhi": "808 のタム(高)", "tommid": "808 のタム(中)", "tomlo": "808 のタム(低)"}.items():
    SYNTH_INFO["sc808_" + _n] = ["808 の打楽器", _d + "。シンセとして鳴らせる"]
SAMPLE_GROUPS = {
    "bd": "キック", "sn": "スネア", "hat": "ハット", "drum": "ドラム", "elec": "エレクトロ", "perc": "打楽器・効果音",
    "ride": "ライド", "tabla": "タブラ", "bass": "ベース(サンプル)", "ambi": "アンビエント", "glitch": "グリッチ",
    "guit": "ギター", "loop": "ループ(長い)", "vinyl": "ビニール", "mehackit": "mehackit", "arovane": "arovane ビート",
    "tbd": "パッド・FX", "misc": "その他",
}
NOT_MUSICAL = {"sound_in", "sound_in_stereo"}  # マイク入力。作曲の音色には出さない


def catalog() -> dict:
    c = json.loads(CATALOG.read_text(encoding="utf-8"))
    samples = sorted({n for names in c["samples"].values() for n in names})
    group_of = {n: g for g, names in c["samples"].items() for n in names}
    synths = sorted(n for n in c["synths"] if n not in NOT_MUSICAL)
    return {"synths": synths, "samples": samples, "chords": CHORD_TYPES, "roots": ROOTS,
            "fx_info": {n: {"label": v[0], "desc": v[1], "mix": v[2], "params": {k: list(q) for k, q in v[3].items()}}
                        for n, v in FX_INFO.items()},
            "synth_info": {n: SYNTH_INFO.get(n, ["その他", ""]) for n in synths},
            "sample_group": {n: SAMPLE_GROUPS.get(group_of[n], group_of[n]) for n in samples}}


def ident(s: str, fallback: str) -> str:
    s = re.sub(r"[^a-z0-9_]", "_", str(s).lower()).strip("_")
    if not s or not s[0].isalpha():
        s = fallback
    return s[:24]


def num(v, lo: float, hi: float, default: float) -> float:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return default
    return min(max(f, lo), hi)


def pitch_sym(p: str) -> str:
    m = PITCH.match(str(p).lower())
    if not m or not -1 <= int(m.group(3)) <= 8:
        raise ValueError(f"音名が不正です: {p}")
    return ":" + p.lower()


def name_midi(n: str) -> int:
    m = PITCH.match(n.lower())
    pc = {"c": 0, "d": 2, "e": 4, "f": 5, "g": 7, "a": 9, "b": 11}[m.group(1)] + {"": 0, "s": 1, "b": -1}[m.group(2)]
    return pc + 12 * (int(m.group(3)) + 1)  # gb4 や db5 のような異名同音も読める


def midi_name(m: int) -> str:
    return ROOTS[m % 12] + str(m // 12 - 1)


def legacy_notes(kind: str, steps: str, prog: list, res: int, cells_bar: int, octave: int) -> list:
    """古い形式(X と - のグリッド + コード進行)を [拍, 音名, 長さ] の並びに直す。bass は根音(E1〜の範囲)、chord は構成音。"""
    steps = re.sub(r"[ |\t]", "", steps)
    out, i = [], 0
    while i < len(steps):
        if steps[i] in "Xxo123456789":
            ln = 1
            while i + ln < len(steps) and steps[i + ln] == "-":
                ln += 1
            root, typ = prog[(i // cells_bar) % len(prog)]
            pc = ROOTS.index(root)
            if kind == "bass":
                m = pc + 24
                while m < 28:
                    m += 12
                midis = [m if m <= 39 else m - 12]
            else:
                midis = [pc + 12 * (octave + 1) + x for x in CHORD_TYPES[typ]]
            out += [[i / res, midi_name(m), ln / res] for m in midis]
            i += ln
        else:
            i += 1
    return out


def norm_steps(raw, want: int, tid: str) -> str:
    """サイドチェインの steps を整える。音の強さは使わず、音はすべて X。"""
    steps = re.sub(r"[ |\t]", "", str(raw or ""))
    if steps and not GRID.match(steps):
        raise ValueError(f"{tid}: パターンに使えない文字があります")
    return (re.sub(r"[xo1-9a-z]", "X", steps) + "." * want)[:want]


def steps_to_hits(raw, res: int, tid: str) -> list:
    """古い形式のドラム steps(X か、ベロシティの文字 1〜9 a〜z)を [拍, ベロシティ, 長さ(拍)] に直す(移行用)。"""
    steps = re.sub(r"[ |\t]", "", str(raw or ""))
    if steps and not GRID.match(steps):
        raise ValueError(f"{tid}: パターンに使えない文字があります")
    out, i = [], 0
    while i < len(steps):
        c = steps[i]
        if c in ".-":
            i += 1
            continue
        if c == "X":
            vel = VEL_DEFAULT
        else:
            vel = quant_vel(legacy_level_vel(c))
        ln = 1
        while i + ln < len(steps) and steps[i + ln] == "-":
            ln += 1
        out.append([i / res, vel, ln / res])
        i += ln
    return out


def fx_track(t: dict, tid: str, v: dict, want: int) -> dict:
    name = v.get("name")
    if name not in FX_INFO:
        raise ValueError(f"{tid}: エフェクトが見つかりません: {name}")
    _, _, mix0, spec = FX_INFO[name]
    raw = v.get("params") if isinstance(v.get("params"), dict) else {}
    params = {}
    for k, (_, lo, hi, d) in spec.items():
        x = num(raw.get(k), lo, hi, d)
        params[k] = int(round(x)) if k in INT_PARAMS else round(x, 3)
    voice = {"name": name, "mix": round(num(v.get("mix"), 0, 1, mix0), 2), "params": params}
    ids = t.get("targets") if isinstance(t.get("targets"), list) else []
    out = {"id": tid, "name": str(t.get("name") or tid)[:24], "kind": "fx", "voice": voice,
           "targets": [ident(i, "x") for i in ids][:24], "mute": bool(t.get("mute")), "solo": False}
    if name == "sidechain":
        out["steps"] = norm_steps(t.get("steps"), want, tid)
    au = t.get("automation")   # {"param": "cutoff", "points": [[拍, 値], …]}: 値を時間で動かす(点の間は直線でなめらかに)
    if isinstance(au, dict) and (au.get("param") in spec or au.get("param") == "mix") and isinstance(au.get("points"), list):
        lo, hi = (0, 1) if au["param"] == "mix" else spec[au["param"]][1:3]
        pts = sorted(((round(num(x[0], 0, want, 0) * 4) / 4, round(num(x[1], lo, hi, lo), 3)) for x in au["points"][:64]),
                     key=lambda x: x[0])   # 拍の順。同じ拍の点は書いた順のまま(値を急に切り替える指定)
        pts = [x for k, x in enumerate(pts) if not k or x != pts[k - 1]]
        if len(pts) >= 2:
            out["automation"] = {"param": au["param"], "points": [list(x) for x in pts]}
    return out


def norm_tempo(raw, beats_total: float) -> list:
    """テンポの点 [拍の位置, BPM]。拍の順(同じ拍の点は書いた順 = 急な切り替え)。"""
    pts = []
    for x in (raw if isinstance(raw, list) else [])[:128]:
        if not isinstance(x, (list, tuple)) or len(x) < 2:
            raise ValueError(f"tempo は [拍の位置, BPM] の形で書いてください: {x}")
        pts.append([round(num(x[0], 0, beats_total, 0) * 16) / 16, round(num(x[1], 40, 240, 120), 2)])
    return sorted(pts, key=lambda x: x[0])


def tempo_points(p: dict) -> list:
    """計算に使う点の列。最初の点より前は曲の BPM なので、最初の点の拍に曲の BPM の点を足す。最後の点より後は最後の値。"""
    pts = p.get("tempo") or []
    return [[pts[0][0], p["bpm"]], *pts] if pts else []


def value_at(pts: list, b: float, after: bool) -> float:
    """点の列の、拍 b での値(点の間は直線)。同じ拍に点が並ぶ(急な切り替え)ときは、after なら切り替えた後の値。"""
    same = [v for bb, v in pts if bb == b]
    if same:
        return same[-1] if after else same[0]
    if b <= pts[0][0]:
        return pts[0][1]
    for (b0, v0), (b1, v1) in zip(pts, pts[1:], strict=False):
        if b0 <= b <= b1:
            return v0 + (v1 - v0) * (b - b0) / (b1 - b0) if b1 > b0 else v1
    return pts[-1][1]


def tempo_warp(p: dict):
    """拍の位置を、曲の BPM で数えた拍に直す関数。生成コードの use_bpm は 1 つのままで、位置と長さを伸び縮みさせてテンポを変える。"""
    pts, base = tempo_points(p), p["bpm"]

    def warp(b: float) -> float:
        if not pts:
            return b
        out = min(b, pts[0][0]) * base / pts[0][1]
        for (b0, v0), (b1, v1) in zip(pts, pts[1:], strict=False):
            x = min(b, b1)
            if x <= b0:
                continue
            if v0 == v1:
                out += (x - b0) * base / v0
            else:   # 直線で変わる区間: 1 拍の時間 base / bpm(x) を積分する
                k = (v1 - v0) / (b1 - b0)
                out += base / k * math.log((v0 + k * (x - b0)) / v0)
        return out + max(b - pts[-1][0], 0) * base / pts[-1][1]

    return warp


def duration_seconds(project: dict) -> float:
    """曲を 1 周鳴らす時間(秒)。テンポの点を含める。"""
    p = validate(project)
    return tempo_warp(p)(p["bars"] * p["meter"]) * 60 / p["bpm"]


def warp_tracks(tracks: list[dict], warp) -> list[dict]:
    """音の位置と長さ、オートメーションの点を、テンポに合わせて伸び縮みさせた写し。"""
    def span(start, length):
        a = warp(start)
        return round(a, 4), round(warp(start + length) - a, 4)

    out = []
    for t in tracks:
        x = {**t}
        if "hits" in x:
            x["hits"] = [[s, h[1], ln] for h in x["hits"] for s, ln in [span(h[0], h[2])]]
        if "notes" in x:
            x["notes"] = [[s, n[1], ln, *n[3:]] for n in x["notes"] for s, ln in [span(n[0], n[2])]]
        if x.get("automation"):
            x["automation"] = {**x["automation"], "points": [[round(warp(b), 4), v] for b, v in x["automation"]["points"]]}
        out.append(x)
    return out


def norm_notes(raw, beats_total: float, res: int) -> list:
    """音程つきの音 [拍の位置, 音名, 長さ, ベロシティ, (ベンド)] を正規化する。"""
    notes = []
    note_res = res * 4
    for n in (raw or [])[:MAX_NOTES]:
        beat = round(num(n[0], 0, beats_total - 0.125, 0) * note_res) / note_res   # 音の位置・長さは 0.0625 拍(64 分)刻み(溜めなどの微妙なずらし用)
        ln = max(round(num(n[2], 0.125, beats_total, 0.5) * note_res) / note_res, 1 / note_res)
        pitch_sym(n[1])
        if len(n) > 3 and n[3] is not None:
            vel = quant_vel(n[3])
        else:
            vel = VEL_DEFAULT
        item = [beat, str(n[1]).lower(), min(ln, beats_total - beat), vel]
        if len(n) > 4 and num(n[4], -24, 24, 0):   # ピッチベンド(半音): 音の長さをかけて、この分だけ音程が動く
            item.append(round(num(n[4], -24, 24, 0), 2))
        notes.append(item)
    notes.sort(key=lambda x: (x[0], name_midi(x[1])))
    return notes


def norm_shelf(raw, meter: int, res: int) -> list:
    """メロディ採掘で拾った断片の棚。曲には鳴らさないが、曲と一緒に残す。"""
    out = []
    for i, f in enumerate((raw if isinstance(raw, list) else [])[:MAX_SHELF]):
        if not isinstance(f, dict):
            continue
        bars = 1 if f.get("bars") == 1 else 2
        notes = norm_notes(f.get("notes"), bars * meter, res)
        if notes:
            out.append({"name": str(f.get("name") or f"断片{i + 1}")[:16], "from": int(num(f.get("from"), 0, MAX_BARS - 1, 0)), "bars": bars, "notes": notes})
    return out


def validate(project: dict) -> dict:
    """範囲外・不正な値は直すか、ValueError。戻り値は正規化したプロジェクト。"""
    cat = catalog()
    bpm = num(project.get("bpm"), 40, 240, 120)
    bars = int(num(project.get("bars"), 1, MAX_BARS, 4))
    res, meter = 4, int(num(project.get("meter"), 2, 7, 4))
    key = project.get("key") or {}
    key_root = key.get("root") if key.get("root") in ROOTS else "c"
    key_scale = key.get("scale") if key.get("scale") in ("major", "minor") else "major"
    prog = []
    for c in (project.get("prog") or [])[:bars]:
        if c is None:  # コードなしの小節(GUI で小節を増やした直後など)
            prog.append(None)
            continue
        root, typ = (c + [None, None])[:2] if isinstance(c, list) else (None, None)
        if root not in ROOTS or typ not in CHORD_TYPES:
            raise ValueError(f"コードが不正です: {c}")
        prog.append([root, typ])
    tonic = [key_root, "minor" if key_scale == "minor" else "major"]
    prog = prog or [tonic]
    cells_bar = res * meter
    tracks, seen = [], set()
    for i, t in enumerate((project.get("tracks") or [])[:MAX_TRACKS]):
        kind = t.get("kind")
        if kind not in KINDS:
            raise ValueError(f"トラックの種類が不正です: {kind}")
        tid = ident(t.get("id") or t.get("name"), f"track{i + 1}")
        while tid in seen:
            tid += "_"
        seen.add(tid)
        v = t.get("voice") or {}
        name = v.get("name")
        if kind == "fx":
            tracks.append(fx_track(t, tid, v, bars * cells_bar))
            continue
        pool = cat["samples"] if kind == "drum" else cat["synths"]
        if kind == "drum" and is_vocal_wav(name):   # 歌声・取り込んだ wav(work/vocals, work/samples 内)は、サンプル名の代わりにパスで指せる
            pass
        elif kind != "drum" and name not in pool and sample_pitches(name):   # 音名つき wav のフォルダ(work/samples/<楽器>)は、音程つきサンプル楽器になる
            pass
        elif name not in pool:
            raise ValueError(f"{tid}: 音色が見つかりません: {name}")
        # 音量 = トラックの amp × ノートごと(ドラムは 1 打ごと)のベロシティ ÷ 100。ベロシティは省略すると 100。
        # 古い形式の voice.velocity(トラック全体。0〜127)は、amp に直す(amp = velocity ÷ 127 × 3)
        if v.get("amp") is not None:
            amp = round(num(v.get("amp"), 0, AMP_MAX, 1.0), 3)
        elif v.get("velocity") is not None:
            amp = round(num(v.get("velocity"), 0, 127, 0) / 127 * 3, 3)
        else:
            amp = 1.0
        voice = {"name": name, "amp": amp, "pan": round(num(v.get("pan"), -1, 1, 0), 2)}
        if kind == "drum" and num(v.get("rate"), -2, 2, 1) not in (0, 1):   # サンプルの再生速度。-1 = 逆再生(リバース)
            voice["rate"] = round(num(v.get("rate"), -2, 2, 1), 2)
        if kind != "drum":
            voice["cutoff"] = int(num(v.get("cutoff"), 20, 130, 100))
            voice["env"] = v.get("env") if v.get("env") in ENVS else "stab"
            if v.get("skip") is not None and num(v.get("skip"), 0, 8, 0) > 0:   # wav 楽器: 元の音の頭を飛ばす秒数(ゆっくり立ち上がる音源の、途中から鳴らす)
                voice["skip"] = round(num(v.get("skip"), 0, 8, 0), 2)
            if num(v.get("vibrato"), 0, 2, 0) > 0:   # wav 楽器: ビブラート(音程の周期的な揺れ)。幅(半音)・速さ(Hz)・かかり始めるまでの拍
                voice["vibrato"] = round(num(v.get("vibrato"), 0, 2, 0), 2)
                voice["vibrato_rate"] = round(num(v.get("vibrato_rate"), 1, 12, 5.5), 2)
                voice["vibrato_delay"] = round(num(v.get("vibrato_delay"), 0, 4, 0.25), 2)
            for key, hi in (("attack", 2), ("release", 4)):   # env の attack / release(拍)を個別に上書きする(省略すると env の値)
                if v.get(key) is not None:
                    voice[key] = round(num(v.get(key), 0, hi, ENV_BEATS[voice["env"]][0 if key == "attack" else 1]), 3)
            if num(v.get("glide"), 0, 2, 0) > 0 and (name in pool or sample_pitches(name)):   # グライド(ポルタメント): 次の音に続くとき、音の最後の glide 拍で次の音程へ滑る
                voice["glide"] = round(num(v.get("glide"), 0, 2, 0), 2)
            if name.startswith("mod_"):   # mod_* は音程を周期的に揺らせる。ビブラート = 小さい mod_range をゆっくり揺らす
                voice["mod_range"] = round(num(v.get("mod_range"), 0, 12, 0.4), 2)    # 揺れの幅(半音)
                voice["mod_phase"] = round(num(v.get("mod_phase"), 0.05, 2, 0.35), 2)  # 揺れの周期(拍)
        if kind != "drum":  # bass / chord / melody はすべて音程つきの音(ピアノロール)
            beats_total = bars * meter
            raw = t.get("notes")
            if raw is None and t.get("steps"):  # 古い形式(コード進行に従うグリッド)は、音程つきの音に直す
                raw = legacy_notes(kind, str(t["steps"]), [c or tonic for c in prog], res, cells_bar, int(num(t.get("octave"), 2, 6, 4)))
            notes = norm_notes(raw, beats_total, res)
            tracks.append({"id": tid, "name": str(t.get("name") or tid)[:24], "kind": kind, "voice": voice,
                           "notes": notes, "mute": bool(t.get("mute")), "solo": bool(t.get("solo"))})
            continue
        # ドラム: hits = [[拍の位置, ベロシティ(整数 0〜127), 長さ(拍。省略すると 1 マス)], …]
        beats_total = bars * meter
        raw = t.get("hits")
        if raw is None and t.get("steps") is not None:   # 古い形式の steps は hits に直す
            raw = steps_to_hits(t["steps"], res, tid)
        hits = {}
        for h in (raw or [])[:MAX_NOTES]:
            if not isinstance(h, (list, tuple)) or not h:
                raise ValueError(f"{tid}: hits は [拍の位置, ベロシティ] の形で書いてください: {h}")
            beat = round(num(h[0], 0, beats_total - 1 / res, 0) * res * 4) / (res * 4)   # 位置は音程つきの音と同じ 0.0625 拍刻み(裏拍の溜め用)
            if len(h) > 1 and h[1] is not None:
                vel = quant_vel(h[1])
            else:
                vel = VEL_DEFAULT
            ln = max(round(num(h[2], 1 / res, beats_total, 1 / res) * res) / res, 1 / res) if len(h) > 2 else 1 / res
            hits[beat] = [beat, vel, min(ln, beats_total - beat)]
        out = {"id": tid, "name": str(t.get("name") or tid)[:24], "kind": kind, "voice": voice, "hits": sorted(hits.values()),
               "mute": bool(t.get("mute")), "solo": bool(t.get("solo"))}
        tracks.append(out)
    for x, raw in zip(tracks, (project.get("tracks") or [])[:MAX_TRACKS], strict=True):  # 表示色(#rrggbb)だけ引き継ぐ
        c = raw.get("color")
        if isinstance(c, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", c):
            x["color"] = c.lower()
    markers = []
    for m in (project.get("markers") or [])[:64]:  # セクション名(小節の位置 + 名前)
        if isinstance(m, dict) and isinstance(m.get("bar"), int) and 0 <= m["bar"] < bars and str(m.get("name") or "").strip():
            markers.append({"bar": m["bar"], "name": str(m["name"]).strip()[:16]})
    markers = sorted({m["bar"]: m for m in markers}.values(), key=lambda m: m["bar"])
    music = {x["id"] for x in tracks if x["kind"] != "fx"}
    for x in tracks:
        if x["kind"] == "fx":  # 存在しないトラックは外す。空 = 全トラック
            x["targets"] = [i for i in x["targets"] if i in music]
    out = {"name": ident(project.get("name"), "song"), "bpm": bpm, "bars": bars, "meter": meter, "res": res,
           "key": {"root": key_root, "scale": key_scale}, "prog": prog, "markers": markers, "tracks": tracks}
    tempo = norm_tempo(project.get("tempo"), bars * meter)
    if tempo:
        out["tempo"] = tempo
    shelf = norm_shelf(project.get("shelf"), meter, res)
    if shelf:
        out["shelf"] = shelf
    return out


def cut_points(pts: list, t0: float, t1: float) -> list:
    """点の列から拍 [t0, t1] を切り出し、頭からの拍に直す。両端には、そこで効いている値を置く。"""
    return [[0, value_at(pts, t0, True)]] + [[b - t0, v] for b, v in pts if t0 < b < t1] + [[t1 - t0, value_at(pts, t1, False)]]


def slice_project(project: dict, start_cell: int = 0, end_cell: int | None = None) -> dict:
    """曲の一部([start_cell, end_cell) マス = 16 分音符)だけを取り出した、先頭から始まるプロジェクト。途中から鳴らす用。"""
    p = validate(project)
    res, meter = p["res"], p["meter"]
    cb = res * meter
    total = p["bars"] * cb
    a = max(0, min(int(start_cell), total - 1))
    b = total if end_cell is None else max(a + 1, min(int(end_cell), total))
    bars = max(1, -(-(b - a) // cb))
    t0, t1 = a / res, b / res   # 拍
    tracks = []
    for t in p["tracks"]:
        x = {**t}
        if "steps" in x:
            x["steps"] = x["steps"][a:b]   # 足りない分は validate が休みで埋める
        if x.get("automation"):   # 範囲の頭の値から始める
            pts = x["automation"]["points"]

            x["automation"] = {**x["automation"], "points": cut_points(pts, t0, t1)}
        if "hits" in x:   # 範囲の中の音だけ。範囲の頭からの拍に直す
            x["hits"] = [[h[0] - t0, h[1], min(h[2], t1 - h[0])] for h in x["hits"] if t0 <= h[0] < t1]
        if "notes" in x:
            notes = []
            for n in x["notes"]:   # 範囲の前から鳴っている音は、範囲の頭から残りの長さで鳴らし直す
                s, e = max(n[0], t0), min(n[0] + n[2], t1)
                if e > s:
                    notes.append([s - t0, n[1], e - s, n[3]] + (n[4:] if (s, e) == (n[0], n[0] + n[2]) else []))
            x["notes"] = notes
        tracks.append(x)
    first = a // cb
    if p.get("tempo"):
        p = {**p, "tempo": cut_points(tempo_points(p), t0, t1)}
    return {**p, "bars": bars, "prog": p["prog"][first : first + bars] or [None], "markers": [], "tracks": tracks}


def bend_rows(notes: list, glide: float):
    """ピッチベンドかグライドがあるトラックの音を、[拍, 音名, 長さ, ベロシティ, ベンド(半音), 滑り始めまでの拍, 滑る拍数] にする。なければ None。
    グライド: 次の音がちょうど続いて始まり(和音なら音程がいちばん近い音へ、7 半音以内)、音程が違うとき、最後の glide 拍で滑る。"""
    if not glide and not any(len(n) > 4 for n in notes):
        return None
    rows = []
    for n in notes:
        bd, gs, g = (n[4] if len(n) > 4 else 0), 0.0, max(n[2], 0.25)
        if len(n) > 4:
            gs, g = 0.0, n[2]
        elif glide:
            nxt = [m for m in notes if m is not n and abs(m[0] - (n[0] + n[2])) < 0.01]
            if nxt:
                d = min((name_midi(m[1]) - name_midi(n[1]) for m in nxt), key=abs)
                if 0 < abs(d) <= 7:
                    g = min(glide, n[2])
                    bd, gs = d, n[2] - g
        rows.append([n[0], n[1], n[2], n[3], bd, gs, g])
    return rows


WAV_DIRS = ("vocals", "samples")   # ユーザー/AI が置いた wav の置き場(work/ の下)
SAMPLE_PITCH = re.compile(r"^([A-Ga-g])([#b]?)(-?\d)$")   # ファイル名の `_` 区切りの 1 語が音名(例 A#3, Bb2, C4)


def is_vocal_wav(name) -> bool:
    """work/vocals/ か work/samples/ の中の、実在する .wav への絶対パスか(歌声・取り込んだ wav を DAW のドラム行で鳴らす用)。"""
    try:
        p = (ROOT / str(name)).resolve()   # 相対パスは ROOT(リポジトリ直下)から。stem に入れても環境で変わらない
        return p.suffix == ".wav" and p.is_file() and any(p.is_relative_to((ROOT / "work" / d).resolve()) for d in WAV_DIRS)
    except (OSError, ValueError):
        return False


def sample_pitches(name) -> list[tuple[int, str]]:
    """work/samples/ の中のフォルダにある、音名つきの wav の一覧 [(MIDI 番号, 絶対パス)]。音名はファイル名の `_` 区切りの 1 語から読む。
    同じ音が複数あれば(ラウンドロビン・マイク違い)、名前順で最初の 1 つ。フォルダでなければ空。"""
    try:
        d = (ROOT / str(name)).resolve()
        if not (d.is_dir() and d.is_relative_to((ROOT / "work" / "samples").resolve())):
            return []
    except (OSError, ValueError):
        return []
    found: dict[int, str] = {}
    for f in sorted(d.rglob("*.wav")):
        for tok in f.stem.split("_"):
            m = SAMPLE_PITCH.match(tok)
            if m:
                letter, acc, octv = m.groups()
                midi = 12 * (int(octv) + 1) + {"c": 0, "d": 2, "e": 4, "f": 5, "g": 7, "a": 9, "b": 11}[letter.lower()] + {"#": 1, "b": -1, "": 0}[acc]
                found.setdefault(midi, str(f))
                break
    return sorted(found.items())


def sample_ref(name: str) -> str:
    if is_vocal_wav(name):
        return json.dumps(str((ROOT / name).resolve()))
    return json.dumps(name) if name.startswith("/") else f":{name}"


def fmt_pattern(steps: str, res: int, meter: int) -> str:
    bar = res * meter
    return " | ".join(" ".join(steps[k : k + res] for k in range(b, min(b + bar, len(steps)), res))
                      for b in range(0, len(steps), bar))


ENV_BEATS = {"pluck": (0, 0.03), "stab": (0.01, 0.15), "pad": (0.4, 1.0), "swell": (0.4, 0.03)}  # attack, release(拍)


def env_beats(voice: dict) -> tuple[float, float]:
    """(attack, release)(拍)。voice に attack / release があれば env の値より優先する。"""
    att, rel = ENV_BEATS[voice["env"]]
    return voice.get("attack", att), voice.get("release", rel)


PIANO_AMP = 0.2   # :piano は他のシンセよりかなり大きく鳴るので、amp に掛けて揃える(目安。録音で確かめる)


def opts_str(voice: dict, kind: str) -> str:
    if kind != "drum" and voice["name"] == "piano":
        # :piano は自然な減衰が音色。attack / cutoff は渡さない(attack は短くする向きにしか効かない)。
        # 音の長さ(sustain)は渡す: 渡さないと、既定の sustain 0 / release 1 で約 1 拍で切れてしまう。長い音ほど長く鳴る。
        # amp は音量と、打鍵の強さ(vel。強いほど明るく硬い音)の両方に効かせる
        parts = [f"amp: {amp_expr(voice)} * {PIANO_AMP:g}", "vel: vel / 127.0"]
        if voice.get("pan"):
            parts.append(f"pan: {voice['pan']:g}")
        return ", ".join(parts)
    parts = [f"amp: {amp_expr(voice)}"]
    if voice.get("pan"):
        parts.append(f"pan: {voice['pan']:g}")
    if voice.get("rate"):
        parts.append(f"rate: {voice['rate']:g}")
    if kind != "drum":
        att, rel = env_beats(voice)
        parts += [f"cutoff: {voice['cutoff']}", f"attack: {att:g}", f"release: {rel:g}"]
        if "mod_range" in voice:
            parts += [f"mod_range: {voice['mod_range']:g}", f"mod_phase: {voice['mod_phase']:g}", "mod_wave: 3"]   # 3 = サイン波
    return ", ".join(parts)


def sample_opts(voice: dict) -> str:
    """音程つきサンプル楽器の sample のオプション。env は attack / release(拍)、sustain は音の長さ l。"""
    att, rel = env_beats(voice)
    parts = [f"amp: {amp_expr(voice)}"]
    if voice.get("pan"):
        parts.append(f"pan: {voice['pan']:g}")
    if voice.get("skip"):
        # start は 0〜1 の割合。秒を、その wav の長さ(秒)で割る。sample_duration は BPM で割った値(拍)を返すので、60 / BPM を掛けて秒に戻す
        parts.append(f"start: {voice['skip']:g} / (sample_duration(f) * 60.0 / current_bpm)")
    return ", ".join(parts + [f"cutoff: {voice['cutoff']}", f"attack: {att:g}", f"release: {rel:g}"])


def active(tracks: list[dict]) -> list[dict]:
    """鳴らすトラック。ソロは音のトラックだけに効く(エフェクトはソロ中も、ミュートしていなければ効く)。"""
    music = [t for t in tracks if t["kind"] != "fx"]
    soloed = [t for t in music if t["solo"]]
    return (soloed or [t for t in music if not t["mute"]]) + [t for t in tracks if t["kind"] == "fx" and not t["mute"]]


def start_value(points: list) -> float:
    """オートメーションの、周の頭の値。0 拍に点が並ぶときは後の値。"""
    head = [v for b, v in points if b <= 0]
    return head[-1] if head else points[0][1]


def fx_opts(fx: dict) -> str:
    v = fx["voice"]
    vals = {"mix": v["mix"], **v["params"]}
    au = fx.get("automation")
    if au:   # オートメーションの最初の値から始める
        vals[au["param"]] = start_value(au["points"])
    return ", ".join(f"{k}: {x:g}" for k, x in vals.items())


def lap_head(name: str, args: str, total: int, lead_total: int | None) -> list[str]:
    """live_loop の中の、音を順に鳴らす部分の始まり。lead_total があれば、1 周目だけ <name>_lead(途中からの分)を鳴らす。"""
    if lead_total is None:
        return ["  t = 0", f"  {name}.each do |{args}|", "    sleep b - t"]
    return [f"  data, len = tick(:lap) == 0 ? [{name}_lead, {lead_total}] : [{name}, {total}]", "  t = 0", f"  data.each do |{args}|", "    sleep b - t"]


def lap_tail(total: int, lead_total: int | None) -> list[str]:
    return [f"  sleep {total if lead_total is None else 'len'} - t", "end"]


def data_lines(name: str, literal: str, comment: str, lead: str | None) -> list[str]:
    return [f"{name} = [{literal}]   # {comment}"] + ([] if lead is None else [f"{name}_lead = [{lead}]   # 1 周目(再生位置から)"])


def auto_loop(f: dict, sfx: str, pad: str, total: int, lead_f: dict | None = None, lead_total: int | None = None) -> list[str]:
    """オートメーションの live_loop: 点と点の間を、<param>_slide でなめらかに動かす。周の終わりで、次の周の頭の値に戻す。"""
    au, fid = f["automation"], f["id"]
    prm = au["param"]

    def segs(pts, end):   # 周の終わりでの急な切り替えは入れない(すぐ次の周の頭の値に戻る)
        return ", ".join(f"[{a[0]:g}, {b[0] - a[0]:g}, {b[1]:g}]" for a, b in zip(pts, pts[1:], strict=False) if not (a[0] == b[0] >= end))

    name = f"auto_{fid}{sfx}"
    lap = total if lead_total is None else "len"
    lines = [*data_lines(name, segs(au["points"], total), f"{f['name']}: [開始の拍, かける拍数, 行き先の値]",
                         None if lead_f is None else segs(lead_f["automation"]["points"], lead_total)),
             f"live_loop :{name} do", *lap_head(name, "b, d, v", total, lead_total),
             f"    control fx_{fid}{sfx}, {prm}_slide: d", f"    control fx_{fid}{sfx}, {prm}: v", "    t = b", "  end",
             f"  sleep [{lap} - t - 0.05, 0].max",
             f"  control fx_{fid}{sfx}, {prm}_slide: 0.05, {prm}: {start_value(au['points']):g}   # 次の周の頭の値に戻す",
             f"  sleep [{lap} - t, 0.05].min", "end"]
    return [pad + ln for ln in lines]


def generate(project: dict, lead: dict | None = None) -> str:
    """プロジェクトから Sonic Pi のコードを作る。lead(範囲の途中から後ろだけを切り出したプロジェクト)があれば、
    各 live_loop の 1 周目だけ lead を鳴らし、2 周目から project 全体を繰り返す。"""
    p = validate(project)
    res, meter, bars = p["res"], p["meter"], p["bars"]
    warp = tempo_warp(p)
    tracks = warp_tracks(p["tracks"], warp) if p.get("tempo") else p["tracks"]
    head_of, lead_total, lead_warp = {}, None, warp
    if lead:
        q = validate(lead)
        lead_warp, lead_total = tempo_warp(q), q["bars"] * meter
        head_of = {t["id"]: t for t in (warp_tracks(q["tracks"], lead_warp) if q.get("tempo") else q["tracks"])}
        if q.get("tempo"):
            lead_total = round(lead_warp(lead_total), 4)
    out = [f"# {p['name']} / {p['bpm']:g} BPM / {bars} 小節 / key {p['key']['root']} {p['key']['scale']}",
           "# DAW 風 GUI(scripts/daw_server.py)が work/daw/ のプロジェクトから生成したコード。",
           HELPERS.read_text(encoding="utf-8").rstrip(), "",
           f"use_bpm {p['bpm']:g}", f"grid_res {res}", f"grid_meter {meter}",
           "# コード進行(ガイド。ピアノロールのコードトーン表示用): " + " / ".join(f"{c[0]} {c[1]}" if c else "なし" for c in p["prog"]), ""]
    play = active(tracks)
    music = [t for t in play if t["kind"] != "fx"]
    fxs = [t for t in play if t["kind"] == "fx"]
    total = round(warp(bars * meter), 4) if p.get("tempo") else bars * meter
    if p.get("tempo"):
        out[-2:-2] = ["# テンポの変化([拍, BPM]。音の位置と長さを伸び縮みさせて反映している): " + " / ".join(f"[{b:g}, {v:g}]" for b, v in p["tempo"])]
    loops: dict[str, list[str]] = {}   # トラック id -> live_loop の行

    def hit_rows(t):
        return ", ".join(f"[{h[0]:g}, {h[1]}]" for h in t["hits"])

    def note_rows(t):
        return ", ".join(f"[{n[0]:g}, {pitch_sym(n[1])}, {n[2]:g}, {n[3]}]" for n in t["notes"])

    def bent_rows(rows):
        return ", ".join(f"[{r[0]:g}, {pitch_sym(r[1])}, {r[2]:g}, {r[3]}, {r[4]:g}, {r[5]:g}, {r[6]:g}]" for r in rows)

    def bends(t, lt, glide, force=False):
        """ベンドつきの行 (全体, 1 周目)。どちらかにあれば、列の数をそろえて両方に作る。なければ (None, None)。"""
        full, part = bend_rows(t["notes"], glide), bend_rows(lt["notes"], glide) if lt else None
        if full is None and part is None and not force:
            return None, None

        def flat(ns):
            return [[n[0], n[1], n[2], n[3], 0, 0, 0.25] for n in ns]

        return full or flat(t["notes"]), (part or flat(lt["notes"])) if lt else None

    for t in music:
        i, v = t["id"], t["voice"]
        lt = head_of.get(i)
        if t["kind"] == "drum":   # 1 マスごとのベロシティで、サンプルを鳴らす
            out += data_lines(f"hits_{i}", hit_rows(t), "[拍の位置, ベロシティ]", hit_rows(lt) if lt else None)
            opts = [f"amp: {amp_expr(v)}"] + ([f"pan: {v['pan']:g}"] if v.get("pan") else []) + ([f"rate: {v['rate']:g}"] if v.get("rate") else [])
            loops[i] = [f"live_loop :{i} do", *lap_head(f"hits_{i}", "b, vel", total, lead_total),
                        f"    sample {sample_ref(v['name'])}, {', '.join(opts)}", "    t = b", "  end", *lap_tail(total, lead_total)]
        elif sample_pitches(v["name"]):   # 音名つき wav: いちばん近い音の wav を rate で音程をずらして鳴らす
            table = ", ".join(f"[{m}, {json.dumps(path)}]" for m, path in sample_pitches(v["name"]))
            out.append(f"smp_{i} = [{table}]   # [MIDI 番号, wav]")
            rows, lead_rows = bends(t, lt, v.get("glide", 0), force=bool(v.get("vibrato")))
            if v.get("vibrato"):   # ビブラート(+グライド): 音の間じゅう、細かい刻みで rate を動かす(0.05 拍ごとに control)
                out += data_lines(f"notes_{i}", bent_rows(rows), "[拍の位置, 音名, 長さ(拍), ベロシティ, ピッチベンド(半音), 滑り始めまでの拍, 滑る拍数]", bent_rows(lead_rows) if lt else None)
                vd, vr, vl = v["vibrato"], v["vibrato_rate"], v["vibrato_delay"]
                loops[i] = [f"live_loop :{i} do", *lap_head(f"notes_{i}", "b, n, l, vel, bd, gs, g", total, lead_total),
                            f"    m, f = smp_{i}.min_by {{ |k, _| (k - note(n)).abs }}",
                            f"    s = sample f, rate: 2**((note(n) - m) / 12.0), {sample_opts(v)}, sustain: l * 60.0 / current_bpm, rate_slide: 0.05",
                            "    in_thread do", "      k = 0.0", "      while k < l",
                            "        sg = (bd != 0 && k >= gs) ? bd * [(k - gs) / g, 1.0].min : 0.0",
                            f"        vb = {vd:g} * [[(k - {vl:g}) / 0.5, 0.0].max, 1.0].min * Math.sin(2 * Math::PI * {vr:g} * k * 60.0 / current_bpm)   # 幅 {vd:g} 半音・{vr:g} Hz。かかり始めは {vl:g} 拍後から 0.5 拍かけて深くなる",
                            "        control s, rate: 2**((note(n) + sg + vb - m) / 12.0)", "        sleep 0.05", "        k += 0.05", "      end", "    end",
                            "    t = b", "  end", *lap_tail(total, lead_total)]
            elif rows is not None:   # グライド・ベンド: sample の rate を、滑り始める拍で次の音程へ動かす(rate_slide)
                out += data_lines(f"notes_{i}", bent_rows(rows), "[拍の位置, 音名, 長さ(拍), ベロシティ, ピッチベンド(半音), 滑り始めまでの拍, 滑る拍数]", bent_rows(lead_rows) if lt else None)
                loops[i] = [f"live_loop :{i} do", *lap_head(f"notes_{i}", "b, n, l, vel, bd, gs, g", total, lead_total),
                            f"    m, f = smp_{i}.min_by {{ |k, _| (k - note(n)).abs }}",
                            f"    s = sample f, rate: 2**((note(n) - m) / 12.0), {sample_opts(v)}, sustain: l * 60.0 / current_bpm, rate_slide: g",
                            "    if bd != 0", "      in_thread do", "        sleep gs", "        control s, rate: 2**((note(n) + bd - m) / 12.0)", "      end", "    end",
                            "    t = b", "  end", *lap_tail(total, lead_total)]
            else:
                out += data_lines(f"notes_{i}", note_rows(t), "[拍の位置, 音名, 長さ(拍), ベロシティ]", note_rows(lt) if lt else None)
                loops[i] = [f"live_loop :{i} do", *lap_head(f"notes_{i}", "b, n, l, vel", total, lead_total),
                            f"    m, f = smp_{i}.min_by {{ |k, _| (k - note(n)).abs }}",
                            f"    sample f, rate: 2**((note(n) - m) / 12.0), {sample_opts(v)}, sustain: l * 60.0 / current_bpm",
                            "    t = b", "  end", *lap_tail(total, lead_total)]
        else:
            rows, lead_rows = bends(t, lt, v.get("glide", 0))
            bent = rows is not None
            if bent:
                out += data_lines(f"notes_{i}", bent_rows(rows), "[拍の位置, 音名, 長さ(拍), ベロシティ, ピッチベンド(半音), 滑り始めまでの拍, 滑る拍数]", bent_rows(lead_rows) if lt else None)
                play = [f"    s = play n, {opts_str(v, 'note')}, sustain: l, note_slide: g",
                        "    if bd != 0", "      in_thread do", "        sleep gs", "        control s, note: note(n) + bd", "      end", "    end"]
            else:
                out += data_lines(f"notes_{i}", note_rows(t), "[拍の位置, 音名, 長さ(拍), ベロシティ]", note_rows(lt) if lt else None)
                play = [f"    play n, {opts_str(v, 'note')}, sustain: l"]
            loops[i] = [f"live_loop :{i} do", f"  use_synth :{v['name']}",
                        *lap_head(f"notes_{i}", f"b, n, l, vel{', bd, gs, g' if bent else ''}", total, lead_total),
                        *play, "    t = b", "  end", *lap_tail(total, lead_total)]
    for f in fxs:
        if f["voice"]["name"] == "sidechain":
            def ducks(x, w):
                return ", ".join(f"{w(k / res):g}" for k, c in enumerate(x["steps"]) if c == "X")

            out += data_lines(f"hits_{f['id']}", ducks(f, warp), f"{f['name']}: 音量を下げる拍の位置", ducks(head_of[f["id"]], lead_warp) if lead else None)
    out.append("")
    # 同じエフェクトの組み合わせが掛かるトラックは、1 つの with_fx(同じエフェクトの実体)を共有する
    groups: dict[tuple, list[str]] = {}
    for t in music:
        chain = tuple(f["id"] for f in fxs if not f["targets"] or t["id"] in f["targets"])
        groups.setdefault(chain, []).append(t["id"])
    by_id = {f["id"]: f for f in fxs}
    for n, (chain, ids) in enumerate(groups.items(), 1):
        body: list[str] = []
        for i in ids:
            body += loops[i] + [""]
        pad = ""
        head: list[str] = []
        sfx = f"_g{n}" if len(groups) > 1 else ""
        # 先頭のエフェクトが最初に音を受ける(いちばん内側)。外側から順に開く
        for fid in reversed(chain):
            f = by_id[fid]
            if f["voice"]["name"] == "sidechain":
                head.append(f"{pad}with_fx :level, amp: 1, amp_slide: 0.02 do |lv_{fid}{sfx}|")
                pad += "  "
                head += duck_loop(f, sfx, pad, total, lead_total)
            else:
                au = f.get("automation")
                var = f" |fx_{fid}{sfx}|" if au else ""
                head.append(f"{pad}with_fx :{f['voice']['name']}, {fx_opts(head_of.get(fid, f))} do{var}")   # 最初の値は、再生を始める位置のもの
                pad += "  "
                if au:
                    head += auto_loop(f, sfx, pad, total, head_of.get(fid), lead_total)
        block = head + [pad + ln if ln else "" for ln in body]
        for _ in chain:
            pad = pad[:-2]
            block.append(f"{pad}end")
        # グループごとに in_thread で並列に起動する。with_fx は 1 つずつ Sonic Pi の準備を待つので、続けて書くと待ち時間が足し算になり、
        # 最後のほうの live_loop が「thread got too far behind time」で止まる(途中から再生したとき、音が消える)
        out += ["in_thread do"] + [("  " + ln if ln else "") for ln in block] + ["end", ""]
    if not music:
        out += ["live_loop :silence do sleep 1 end", ""]
    return "\n".join(out)


def duck_loop(f: dict, sfx: str, pad: str, total: int, lead_total: int | None = None) -> list[str]:
    """サイドチェインの live_loop: hits の位置で :level の amp を下げ、すぐ戻す。"""
    fid, p = f["id"], f["voice"]["params"]
    lv = f"lv_{fid}{sfx}"
    lines = [f"live_loop :duck_{fid}{sfx} do", *lap_head(f"hits_{fid}", "b", total, lead_total),
             f"    control {lv}, amp_slide: 0.02", f"    control {lv}, amp: {1 - p['depth']:g}", "    sleep 0.04",
             f"    control {lv}, amp_slide: {p['release']:g}", f"    control {lv}, amp: 1", "    t = b + 0.04", "  end",
             *lap_tail(total, lead_total)]
    return [pad + ln for ln in lines]


STEMS = ROOT / "stems"


def validate_stem(d: dict) -> dict:
    """stem(トラックの雛形)を検証して正規化する。stem は音色だけを持ち、パターン・音は持たない(追加すると必ず空のトラックになる)。"""
    kind = d.get("kind")
    t = {"id": "stem", "name": d.get("name"), "kind": kind, "voice": d.get("voice")}
    n = validate({"bars": 1, "meter": 4, "prog": [["c", "major"]], "tracks": [t]})["tracks"][0]
    return {"name": n["name"], "kind": kind, "voice": n["voice"], "description": str(d.get("description") or "")[:120],
            "source": "ai" if d.get("source") == "ai" else "user"}  # ai = AI(Claude)が作った stem


def list_stems() -> list[dict]:
    out = []
    for f in sorted(STEMS.glob("*.json")) if STEMS.is_dir() else []:
        try:
            out.append({"id": f.stem, **validate_stem(json.loads(f.read_text(encoding="utf-8")))})
        except (ValueError, json.JSONDecodeError):
            continue  # 壊れた stem は一覧に出さない(ファイルは触らない)
    return out


PRESETS_DIR = ROOT / "presets"


def validate_preset(d: dict) -> dict:
    """プリセット = 曲の状態まるごと(BPM・小節数・キー・コード進行・全トラックの音色とパターン/音)。検証して正規化する。"""
    name = str(d.get("name") or "").strip()[:40]
    if not name:
        raise ValueError("名前が空です")
    p = validate(d.get("project") or {})
    p.pop("shelf", None)  # 採掘の棚は作業中のメモ。プリセットには入れない
    for t in p["tracks"]:
        t["mute"] = t["solo"] = False  # ミュート/ソロは保存しない
    return {"name": name, "description": str(d.get("description") or "")[:120], "project": p}


def list_presets() -> list[dict]:
    out = []
    for f in sorted(PRESETS_DIR.glob("*.json")) if PRESETS_DIR.is_dir() else []:
        try:
            out.append({"id": f.stem, **validate_preset(json.loads(f.read_text(encoding="utf-8")))})
        except (ValueError, json.JSONDecodeError):
            continue
    return out


def main() -> None:
    """CLI(AI が DAW のファイルを書いたあとの確認用)。
    stems          stems/ の全ファイルを検証して、誤りの理由を出す
    check <名前>   work/daw/<名前>.json を検証する(誤りはその理由を出す)
    export <名前> [出力先.rb]   プロジェクトから Sonic Pi のコードを書き出す(既定 work/daw/<名前>.rb)"""
    import sys
    args = sys.argv[1:]
    usage = "使い方: daw_codegen.py stems | check <名前> | export <名前> [出力先.rb]"
    if args == ["stems"]:
        bad = 0
        for f in sorted(STEMS.glob("*.json")):
            try:
                st = validate_stem(json.loads(f.read_text(encoding="utf-8")))
                print(f"OK   {f.name}: {st['name']}({st['kind']} / {st['voice']['name']})")
            except (ValueError, json.JSONDecodeError) as e:
                bad += 1
                print(f"誤り {f.name}: {e}")
        sys.exit(2 if bad else 0)
    if len(args) in (2, 3) and args[0] in ("check", "export") and (args[0] == "export" or len(args) == 2):
        src = ROOT / "work" / "daw" / f"{ident(args[1], 'song')}.json"
        try:
            proj = json.loads(src.read_text(encoding="utf-8"))
            p = validate(proj)
        except (OSError, ValueError) as e:  # JSONDecodeError は ValueError
            sys.exit(f"誤り {src.name}: {e}")
        if args[0] == "check":
            print(f"OK   {src.name}: {p['bpm']:g} BPM / {p['bars']} 小節 / " + " ".join(f"{t['id']}({t['kind']})" for t in p["tracks"]))
            return
        out = ROOT / args[2] if len(args) == 3 else src.with_suffix(".rb")
        out.write_text(generate(proj), encoding="utf-8")
        print(f"書き出しました: {out}(次に uv run scripts/live_check.py {out.relative_to(ROOT)})")
        return
    sys.exit(usage)


if __name__ == "__main__":
    main()
