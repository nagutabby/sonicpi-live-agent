"""code-pane: 生成コードの表示と書き出し。"""

from conftest import melody, project

C = "code-pane"


def open_code(daw, **kw):
    daw.open(project(), only=C, **kw)


def test_曲から作ったコードが表示される(daw):
    """手書きせず、画面の内容から生成する。
    決定: AGENTS.md に記載
    """
    open_code(daw)
    daw.page.wait_for_function("() => document.querySelector('#pane pre').textContent.includes('live_loop :mel')")


def test_dawフォルダへの書き出し(daw):
    """work/daw/<曲名>.rb。
    決定: AGENTS.md に記載
    """
    open_code(daw)
    daw.page.get_by_role("button", name="work/daw/").click()
    daw.page.wait_for_timeout(200)
    assert daw.posts("/api/export")[0]["target"] == "daw"


def test_current_rbへの書き出しは確認する(daw):
    """ライブ用のファイルを置き換えるため。
    決定: AGENTS.md に記載
    """
    open_code(daw)
    daw.answers.append(False)
    daw.page.get_by_role("button", name="work/current.rb").click()
    daw.page.wait_for_timeout(200)
    assert daw.dialogs and not daw.posts("/api/export")


def rename(daw, name):
    f = daw.page.locator(".settings label").filter(has_text="曲名").locator("input")
    f.fill(name)
    f.press("Enter")
    daw.page.wait_for_timeout(200)


def test_曲名を変えると改名されて古い名前は残らない(daw):
    """「曲名」は改名。複製は「別名で保存」で行う。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    open_code(daw)
    rename(daw, "renamed")
    assert list(daw.server.projects) == ["renamed"]
    assert daw.st("P", "x.name") == "renamed"


def test_改名したあと元に戻しても古い名前の曲はできない(daw):
    """改名は元に戻す対象にしない。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    open_code(daw)
    f = daw.page.locator(".settings label").filter(has_text="曲名").locator("input")
    daw.page.evaluate("() => { window.daw.s.P.bpm = 150; window.daw.dirty(); }")
    rename(daw, "renamed")
    f.blur()
    daw.page.evaluate("() => window.daw.undo()")
    daw.page.wait_for_timeout(900)
    assert list(daw.server.projects) == ["renamed"]
    assert daw.st("P", "[x.name, x.bpm]") == ["renamed", 120]


def test_曲名を既にある名前にしてもほかの曲を上書きしない(daw):
    """別の曲を黙って消さない。改名を断り、今の名前のままにする。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    open_code(daw, projects=[project(melody(name="残すメロディ"), name="keep")])
    rename(daw, "keep")
    assert [t["name"] for t in daw.saved("keep")["tracks"]] == ["残すメロディ"]
    assert daw.st("P", "x.name") == "song"