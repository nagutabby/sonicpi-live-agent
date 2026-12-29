"""arrangement: ルーラー、コード、トラックの行と「トラックを追加」をまとめる部品。"""

from conftest import project

C = "arrangement"


def test_トラックを追加ボタンでstemの一覧が開く(daw):
    """stem から空のトラックを作る。
    決定: AGENTS.md に記載
    """
    daw.open(project(), only=C)
    daw.page.get_by_role("button", name="＋ トラックを追加").click()
    assert daw.page.locator(".spop .srow").count() == 2


def test_一覧のstemを選ぶと空のトラックが増える(daw):
    """音は入れない。
    決定: AGENTS.md に記載
    """
    daw.open(project(), only=C)
    daw.page.get_by_role("button", name="＋ トラックを追加").click()
    daw.page.locator(".spop .srow").filter(has_text="リード").click()
    assert len(daw.tids()) == 3
    assert daw.st("P", "x.tracks[2].notes") == []


def test_一覧の検索で候補が絞られる(daw):
    """名前・説明・音色で探す。
    決定: 未確認
    """
    daw.open(project(), only=C)
    daw.page.get_by_role("button", name="＋ トラックを追加").click()
    daw.page.locator(".spop input").fill("主旋律")
    assert daw.page.locator(".spop .srow").count() == 1
