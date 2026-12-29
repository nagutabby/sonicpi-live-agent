"""velocity-lane: 音の強さ(ベロシティ)の編集。"""

from conftest import drum, melody, project

C = "velocity-lane"


def at(daw, beat, vel):
    """ベロシティ欄の、beat 拍目の棒の上で、強さ vel の高さの点。"""
    b = daw.box("#vlin")
    return b["x"] + 48 + beat * 4 * daw.rcw() + 4, b["y"] + 10 + 70 - vel / 120 * 70


def test_音の棒をドラッグすると強さが10刻みで変わる(daw):
    """棒の高さがベロシティ。
    決定: AGENTS.md に記載
    """
    daw.open(project(melody()), only=C, track="mel")
    daw.drag(at(daw, 0, 80), at(daw, 0, 120))
    assert daw.track("mel")["notes"][0][3] == 120
    assert daw.track("mel")["notes"][1][3] == 80


def test_ドラムの棒をドラッグすると強さが変わる(daw):
    """ドラムも同じ欄で決める。
    決定: AGENTS.md に記載
    """
    daw.open(project(drum()), only=C, track="kick")
    daw.drag(at(daw, 1, 100), at(daw, 1, 40))
    assert daw.track("kick")["hits"][1][1] == 40


def test_横になぞると続けて強さが決まる(daw):
    """クレッシェンドを 1 回の操作で描ける。
    決定: 未確認
    """
    daw.open(project(melody()), only=C, track="mel")
    daw.drag(at(daw, 0, 30), at(daw, 2, 30))
    assert [n[3] for n in daw.track("mel")["notes"]] == [30, 30, 30]


def test_棒のない所をクリックしても元に戻す対象は増えない(daw):
    """変化のない操作は、履歴に残さない。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open(project(melody()), only=C, track="mel")
    daw.click(at(daw, 3.5, 60))
    assert daw.st("hist", "x.length") == 0
