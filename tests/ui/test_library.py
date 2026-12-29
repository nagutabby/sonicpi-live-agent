"""library: stem とプリセットの管理。"""

from conftest import project

C = "library"


def open_lib(daw, **kw):
    daw.open(project(), only=C, track="mel", **kw)


def search(daw):
    return daw.page.get_by_placeholder("stem を検索")


def card(daw, name):
    return daw.page.locator("#pane div[style*='border-left']").filter(has_text=name)


def test_手作りのstemは最初は表示されない(daw):
    """AI が作った stem だけを出す。
    決定: 未確認
    """
    open_lib(daw)
    assert card(daw, "手作りベル").count() == 0


def test_AI以外も表示にチェックすると手作りも出る(daw):
    """表示の切り替え。
    決定: 未確認
    """
    open_lib(daw)
    daw.page.get_by_text("AI 以外も表示").click()
    assert card(daw, "手作りベル").count() == 1


def test_検索欄に入力するとstemが絞られる(daw):
    """名前・説明・音色で探す。
    決定: 未確認
    """
    open_lib(daw)
    search(daw).fill("主旋律")
    assert card(daw, "リード").count() == 1
    assert card(daw, "キック").count() == 0


def test_文字を入力しても検索欄は作り直されない(daw):
    """日本語は変換してから確定する。欄が差し替わると変換が切れる。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    open_lib(daw)
    el = search(daw).element_handle()
    search(daw).press_sequentially("リ")
    daw.page.wait_for_timeout(100)
    assert el.evaluate("e => e.isConnected")


def test_追加ボタンで空のトラックが増える(daw):
    """音は入れない。
    決定: AGENTS.md に記載
    """
    open_lib(daw)
    card(daw, "リード").get_by_role("button", name="＋ 追加").click()
    assert len(daw.tids()) == 3


def test_選んでいるトラックをstemに登録できる(daw):
    """音色だけを保存し、音は保存しない。
    決定: AGENTS.md に記載
    """
    open_lib(daw)
    daw.page.get_by_role("button", name="を stem に登録").click()
    daw.page.wait_for_timeout(200)
    stem = daw.posts("/api/stem")[0]["stem"]
    assert stem["voice"]["name"] == "prophet" and "notes" not in stem


def test_削除ボタンは確認のうえでstemを消す(daw):
    """曲のトラックは残る。
    決定: 未確認
    """
    open_lib(daw)
    card(daw, "リード").get_by_role("button", name="削除").click()
    daw.page.wait_for_timeout(200)
    assert daw.dialogs and daw.posts("/api/stem/delete") == [{"id": "lead"}]


def test_編集画面で名前を変えて保存できる(daw):
    """stem の定義を直す。
    決定: AGENTS.md に記載
    """
    open_lib(daw)
    card(daw, "リード").get_by_role("button", name="編集").click()
    daw.page.locator(".ovp label").filter(has_text="名前").locator("input").fill("リード改")
    daw.page.get_by_role("button", name="保存", exact=True).click()
    daw.page.wait_for_timeout(200)
    assert daw.posts("/api/stem")[0]["stem"]["name"] == "リード改"


def test_プリセットの削除は確認のうえで行う(daw):
    """いまの曲は変わらない。
    決定: 未確認
    """
    open_lib(daw, presets=[{"id": "p1", "name": "型A", "project": project()}])
    card(daw, "型A").get_by_role("button", name="削除").click()
    daw.page.wait_for_timeout(200)
    assert daw.dialogs and daw.posts("/api/preset/delete") == [{"id": "p1"}]
