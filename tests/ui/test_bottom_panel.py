"""bottom-panel: 下のパネルのタブと高さ。"""

from conftest import project

C = "bottom-panel"


def test_ライブラリのタブを押すとstemの一覧になる(daw):
    """下のパネルは 3 つのタブ。
    決定: AGENTS.md に記載
    """
    daw.open(project(), only=C)
    daw.page.locator("#tabs button").nth(1).click()
    assert daw.page.get_by_placeholder("stem を検索").is_visible()


def test_コードのタブを押すと生成コードが出る(daw):
    """Sonic Pi のコードを確認できる。
    決定: AGENTS.md に記載
    """
    daw.open(project(), only=C)
    daw.page.locator("#tabs button").nth(2).click()
    daw.page.wait_for_function("() => document.querySelector('#pane pre').textContent.includes('live_loop')")


def test_境目をドラッグするとパネルの高さが変わる(daw):
    """エディタを広げる。
    決定: 未確認
    """
    daw.open(project(), only=C)
    before = daw.box("#bot")["height"]
    s = daw.box("#split")
    daw.drag((s["x"] + 500, s["y"] + 3), (s["x"] + 500, s["y"] - 97))
    assert daw.box("#bot")["height"] == before + 100
