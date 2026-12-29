"""途中から繰り返し再生するとき: 1 周目は再生位置から、2 周目からは範囲の頭から。

生成した Sonic Pi のコードを、音を鳴らさない模擬の Ruby で実行して、鳴る拍を調べる。
決定: ユーザー(欠陥として修正、2026-12-29)
"""

import json
import shutil
import subprocess

import daw_codegen as g
import daw_server
import pytest

MOCK = r"""
require "json"
$events, $now, $loops, $current, $ticks = [], 0.0, [], nil, Hash.new(-1)
def define(name, &blk) = Object.send(:define_method, name, &blk)
def use_bpm(_) = nil
def use_synth(_) = nil
def current_bpm = 120.0
def note(_) = 0
def sleep(x) = $now += x
def tick(key = :a) = $ticks[[$current, key]] += 1
def live_loop(name, &blk) = $loops << [name, blk]
def in_thread
  t = $now
  yield
  $now = t if $current
end
def with_fx(name, opts = {})
  $events << ["fx", 0.0, name, opts]
  yield(name)
end
def record(kind, what, opts) = $events << [$current, $now.round(3), what || kind, opts]
def sample(name, opts = {}) = record("sample", name, opts)
def play(n, opts = {}) = record("play", n, opts)
def control(_, opts = {}) = record("control", "control", opts)
"""


def run(code, beats):
    """コードを beats 拍ぶん実行して、[ループ名, 拍, 鳴らしたもの, 引数] の一覧を返す。"""
    ruby = shutil.which("ruby")
    if not ruby:
        pytest.skip("ruby がない")
    runner = f"""
$loops.each do |name, blk|
  $current, $now = name, 0.0
  blk.call while $now < {beats}
end
puts JSON.generate($events.select {{ |e| e[0] == "fx" || e[1] < {beats} }})
"""
    r = subprocess.run([ruby], input=MOCK + code + runner, capture_output=True, text=True, timeout=30)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout.splitlines()[-1])


def song(*tracks, bars=2):
    return {"name": "s", "bpm": 120, "bars": bars, "key": {"root": "c", "scale": "minor"}, "prog": [None] * bars, "tracks": list(tracks)}


def drum(hits):
    return {"id": "k", "name": "k", "kind": "drum", "voice": {"name": "bd_haus"}, "hits": [[h, 60] for h in hits]}


def saw(notes, **voice):
    return {"id": "m", "name": "m", "kind": "melody", "voice": {"name": "saw", **voice}, "notes": notes}


def from_bar_2(proj):
    """2 小節目(4 拍目)から繰り返し再生するコード。"""
    return g.generate(g.slice_project(proj, 0), lead=g.slice_project(proj, 16))


def times(events, loop):
    """そのループが音を鳴らした拍(音量や高さを動かす control は数えない)。"""
    return [e[1] for e in events if e[0] == loop and e[2] != "control"]


def test_1周目は途中からで2周目からは範囲の頭から():
    # 1 小節目の 0 拍と、2 小節目の 1 拍(曲の 5 拍目)に音がある
    ev = run(from_bar_2(song(drum([0, 5]))), 20)
    # 1 周目(4 拍): 5 拍目の音 → 2 周目(8 拍): 0 拍目と 5 拍目 → 3 周目
    assert times(ev, "k") == [1, 4, 9, 12, 17]


def test_再生位置をまたぐ音は1周目は残りの長さで鳴る():
    ev = run(from_bar_2(song(saw([[3, "c4", 2, 60]]))), 12)
    assert [(e[1], e[3]["sustain"]) for e in ev if e[0] == "m"] == [(0, 1), (7, 2)]


def test_片方にだけベンドがあっても実行できる():
    ev = run(from_bar_2(song(saw([[0, "c4", 1, 60, 2], [5, "d4", 1, 60]]))), 12)
    assert times(ev, "m") == [1, 4, 9]


def test_サイドチェインも2周目は範囲の頭から():
    sc = {"id": "f", "name": "f", "kind": "fx", "voice": {"name": "sidechain"}, "targets": [], "steps": "X" + "." * 19 + "X" + "." * 11}
    ev = run(from_bar_2(song(drum([0]), sc)), 12)
    downs = [e[1] for e in ev if e[0] == "duck_f" and e[3].get("amp", 1) < 1]
    assert downs == [1, 4, 9]


def test_オートメーションは1周目は再生位置の値から始まる():
    fx = {"id": "f", "name": "f", "kind": "fx", "voice": {"name": "lpf"}, "targets": [],
          "automation": {"param": "cutoff", "points": [[0, 50], [8, 130]]}}
    ev = run(from_bar_2(song(drum([0]), fx)), 12)
    assert [e[3]["cutoff"] for e in ev if e[0] == "fx"] == [90]
    assert moves(ev) == [(0, 130), (3.95, 50), (4, 130), (11.95, 50)]   # 2 周目の前に、範囲の頭の値(90 ではなく 50)へ


def moves(events):
    """オートメーションが値を指示した (拍, 行き先の値)。"""
    return [(e[1], e[3]["cutoff"]) for e in events if e[0] == "auto_f" and "cutoff" in e[3]]


def sweep(points):
    fx = {"id": "f", "name": "f", "kind": "fx", "voice": {"name": "lpf"}, "targets": [], "automation": {"param": "cutoff", "points": points}}
    return g.generate(song(drum([0]), fx))


def test_オートメーションは2周目も最初の値から動く():
    ev = run(sweep([[0, 50], [8, 130]]), 24)
    assert moves(ev) == [(0, 130), (7.95, 50), (8, 130), (15.95, 50), (16, 130), (23.95, 50)]


def test_周の終わりに点が2つあっても周の長さは変わらない():
    ev = run(sweep([[0, 50], [8, 60], [8, 130]]), 16)
    assert [t for t, v in moves(ev) if v == 60] == [0, 8]


class Sent(daw_server.Player):
    """Sonic Pi を起動せず、送るコードだけを受け取る。"""

    def __init__(self):
        super().__init__()
        self.ready.set()
        self.sent = ""

    def start(self):
        pass

    def _send(self, text):
        if text.startswith("PLAY "):
            with open(text[5:], encoding="utf-8") as f:
                self.sent = f.read()


@pytest.mark.parametrize(("loop_from", "has_lead"), [(0, True), (16, False), (None, False)])
def test_範囲の途中から鳴らすときだけ1周目を分ける(loop_from, has_lead):
    p = Sent()
    p.play({"project": song(drum([0, 5])), "start_cell": 16, "end_cell": 32, "loop": True, "loop_from": loop_from})
    assert ("hits_k_lead" in p.sent) is has_lead


def test_繰り返さないときは1周目の長さで停止を予約する():
    p = Sent()
    p.play({"project": song(drum([0])), "start_cell": 16, "end_cell": 32, "loop": False, "loop_from": 0})
    assert p.stopper.interval == pytest.approx(2.0 + 2.5)   # 4 拍 = 2 秒
    p.stopper.cancel()


def test_2周目の途中で繰り返しを切ると範囲の終わりに停止を予約する():
    p = Sent()
    p.first, p.seconds, p.started = 2.0, 4.0, daw_server.time.monotonic() - 3.0   # 2 周目の 1 秒目
    p.set_loop(False)
    assert p.stopper.interval == pytest.approx(3.0 + 2.5, abs=0.2)
    p.stopper.cancel()


def test_同じ拍の2点は書いた順で切り替わる():
    ev = run(sweep([[0, 130], [4, 130], [4, 50], [8, 50]]), 8)
    assert [v for t, v in moves(ev) if t == 4] == [50, 50]   # 4 拍目で 130 から 50 へ下げ、そのまま保つ


def test_頭に2点あるときは後の値から始まる():
    code = sweep([[0, 50], [0, 90], [8, 130]])
    ev = run(code, 16)
    assert [e[3]["cutoff"] for e in ev if e[0] == "fx"] == [90]
    assert (7.95, 90) in moves(ev)


def test_終わりの拍の切り替えは2周目の最初の値を崩さない():
    ev = run(sweep([[0, 50], [8, 130], [8, 60]]), 16)
    assert moves(ev) == [(0, 130), (7.95, 50), (8, 130), (15.95, 50)]


@pytest.mark.parametrize(("start", "first"), [(16, 50), (8, 130)])
def test_切り出しは切り替えの前後の値を守る(start, first):
    """切り出しの頭がちょうど切り替えの拍なら、切り替えた後の値から。終わりがその拍なら、切り替える前の値で終わる。"""
    fx = {"id": "f", "name": "f", "kind": "fx", "voice": {"name": "lpf"}, "targets": [],
          "automation": {"param": "cutoff", "points": [[0, 130], [4, 130], [4, 50], [8, 50]]}}
    proj = song(drum([0]), fx)
    assert g.slice_project(proj, start)["tracks"][1]["automation"]["points"][0] == [0, first]
    assert g.slice_project(proj, 0, 16)["tracks"][1]["automation"]["points"][-1] == [4, 130]
