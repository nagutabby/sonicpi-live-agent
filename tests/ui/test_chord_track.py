"""chord-track: 小節ごとのコード進行。"""

from conftest import project

C = "chord-track"


def chord(daw, i):
    return daw.page.locator(".cb").nth(i)


def test_コードをクリックすると選択画面が開く(daw):
    """小節ごとに選ぶ。
    決定: 未確認
    """
    daw.open(project(), only=C)
    chord(daw, 0).click()
    assert daw.page.locator(".pop").is_visible()


def test_根音を選ぶとその小節のコードが変わる(daw):
    """種類はそのまま。
    決定: 未確認
    """
    daw.open(project(), only=C)
    chord(daw, 0).click()
    daw.page.locator(".pop .g").first.get_by_role("button", name="G", exact=True).click()
    assert daw.st("P", "x.prog[0]") == ["g", "minor"]


def test_種類を選ぶとコードの種類が変わる(daw):
    """根音はそのまま。
    決定: 未確認
    """
    daw.open(project(), only=C)
    chord(daw, 0).click()
    daw.page.locator(".pop .g").nth(1).get_by_role("button", name="m7", exact=True).click()
    assert daw.st("P", "x.prog[0]") == ["c", "minor7"]


def test_コードを消すとその小節はコードなしになる(daw):
    """コードは任意。
    決定: AGENTS.md に記載
    """
    daw.open(project(), only=C)
    chord(daw, 1).click()
    daw.page.get_by_role("button", name="コードを消す").click()
    assert daw.st("P", "x.prog[1]") is None


def test_コマンドクリックは小節の選択になる(daw):
    """⌘ を押すと編集画面は出ない。
    決定: 未確認
    """
    daw.open(project(), only=C)
    chord(daw, 1).click(modifiers=["Meta"])
    assert daw.st("bsel", "[...x.bars]") == [1]
    assert daw.page.locator(".pop").count() == 0
