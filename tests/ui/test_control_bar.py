"""control-bar: 再生系、LCD、道具の切り替え、メニュー。"""

from conftest import melody, project

C = "control-bar"


def open_bar(daw, **kw):
    daw.open(kw.pop("proj", None) or project(), only=C, **kw)


def test_鉛筆ボタンで鉛筆ツールになる(daw):
    """道具はボタンでも切り替える。
    決定: ユーザー
    """
    open_bar(daw)
    daw.page.locator("#tpen").click()
    assert daw.st("tool") == "pencil"


def test_選択ボタンで選択ツールに戻る(daw):
    """道具は 2 つで、どちらか一方。
    決定: ユーザー
    """
    open_bar(daw)
    daw.page.locator("#tpen").click()
    daw.page.locator("#tsel").click()
    assert daw.st("tool") == "select"


def test_エディタボタンで下のエディタが隠れる(daw):
    """トラックを広く見る。
    決定: AGENTS.md に記載
    """
    open_bar(daw)
    daw.page.locator("#fs").click()
    assert daw.page.evaluate("() => document.body.classList.contains('fs')")


def test_再生ボタンで再生位置から曲が送られる(daw):
    """▶ は Sonic Pi にコードを送る。
    決定: AGENTS.md に記載
    """
    open_bar(daw)
    daw.page.locator("#play").click()
    daw.page.wait_for_timeout(200)
    body = daw.posts("/api/play")[0]
    assert (body["start_cell"], body["end_cell"], body["loop"]) == (0, 64, True)


def test_再生中の再生ボタンで停止する(daw):
    """同じボタンで入り切り。
    決定: AGENTS.md に記載
    """
    open_bar(daw)
    daw.page.locator("#play").click()
    daw.page.wait_for_timeout(200)
    daw.page.locator("#play").click()
    daw.page.wait_for_timeout(100)
    assert daw.st("playing") is False
    assert daw.posts("/api/stop")


def test_停止中の停止ボタンは先頭へ戻る(daw):
    """Logic と同じく、止まっていれば頭出し。
    決定: 未確認
    """
    open_bar(daw)
    daw.page.evaluate("() => { window.daw.s.cursor = 32; }")
    daw.page.locator("#stop").click()
    assert daw.st("cursor") == 0


def test_先頭へボタンで再生位置が先頭になる(daw):
    """⏮ は頭出し。
    決定: 未確認
    """
    open_bar(daw)
    daw.page.evaluate("() => { window.daw.s.cursor = 32; }")
    daw.page.locator("#rew").click()
    assert daw.st("cursor") == 0


def test_サイクルを切ると繰り返さずに再生する(daw):
    """↻ は繰り返しの入り切り。
    決定: 未確認
    """
    open_bar(daw)
    daw.page.locator("#cycle").click()
    daw.page.locator("#play").click()
    daw.page.wait_for_timeout(200)
    assert daw.posts("/api/play")[0]["loop"] is False


def play_one_bar(daw):
    """1 周がちょうど 1 秒の曲を再生する。"""
    daw.page.locator("#play").click()
    daw.page.wait_for_timeout(200)


def test_再生中にサイクルを切ると今の周の終わりで止まる(daw):
    """途中で音を切らず、区切りのよいところで止める。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    open_bar(daw, proj=project(bars=1) | {"bpm": 240})
    play_one_bar(daw)
    daw.page.wait_for_timeout(1600)
    daw.page.locator("#cycle").click()
    assert daw.st("playing") is True
    assert daw.posts("/api/loop") == [{"loop": False}]
    daw.page.wait_for_function("() => !window.daw.s.playing")


def test_再生中にサイクルを入れると止まらず繰り返す(daw):
    """サーバー側の停止の予約も取り消して、画面と音をそろえる。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    open_bar(daw, proj=project(bars=1) | {"bpm": 240})
    daw.page.locator("#cycle").click()
    play_one_bar(daw)
    daw.page.locator("#cycle").click()
    daw.page.wait_for_timeout(1800)
    assert daw.posts("/api/loop") == [{"loop": True}]
    assert daw.st("playing") is True


def test_BPMを入力して確定するとテンポが変わる(daw):
    """LCD の数値を直接打てる。
    決定: 未確認
    """
    open_bar(daw)
    daw.page.locator("#bpm").fill("150")
    daw.page.locator("#bpm").press("Enter")
    assert daw.st("P", "x.bpm") == 150


def test_BPMを空にして確定しても前のテンポのまま(daw):
    """空の入力は取り消しとして扱う。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    open_bar(daw)
    daw.page.locator("#bpm").fill("")
    daw.page.locator("#bpm").press("Enter")
    assert daw.st("P", "x.bpm") == 120


def test_BPMを上にドラッグするとテンポが上がる(daw):
    """数値の欄は、上下のドラッグでも変えられる。
    決定: 未確認
    """
    open_bar(daw)
    b = daw.box("#bpm")
    daw.drag((b["x"] + 20, b["y"] + 10), (b["x"] + 20, b["y"] - 30))
    assert daw.st("P", "x.bpm") == 140


def test_範囲外のBPMは上限に直される(daw):
    """40〜240。
    決定: AGENTS.md に記載
    """
    open_bar(daw)
    daw.page.locator("#bpm").fill("999")
    daw.page.locator("#bpm").press("Enter")
    assert daw.st("P", "x.bpm") == 240


def test_キーの根音を選ぶと曲のキーが変わる(daw):
    """LCD のキー欄。
    決定: 未確認
    """
    open_bar(daw)
    daw.page.locator("#kroot").select_option("g")
    assert daw.st("P", "x.key.root") == "g"


def test_スナップを選ぶと音を動かす単位が変わる(daw):
    """1拍・1/2拍・1/4拍。
    決定: AGENTS.md に記載
    """
    open_bar(daw)
    daw.page.locator("#snap").select_option("4")
    assert daw.st("snapC") == 4


def test_拡大ボタンで横幅が広がる(daw):
    """＋ － は横のズーム。
    決定: AGENTS.md に記載
    """
    open_bar(daw)
    before = daw.cw()
    daw.page.locator("#zin").click()
    assert daw.cw() > before


def test_縮小ボタンで横幅が狭くなる(daw):
    """＋ － は横のズーム。
    決定: AGENTS.md に記載
    """
    open_bar(daw)
    before = daw.cw()
    daw.page.locator("#zout").click()
    assert daw.cw() < before


def test_メニューボタンでメニューが開く(daw):
    """曲・プリセット・並べ替え・ヘルプは ☰ の中。
    決定: ユーザー(Logic 風の画面)
    """
    open_bar(daw)
    daw.page.locator("#menubtn").click()
    assert daw.page.locator("#menu").is_visible()


def test_メニューの外をクリックすると閉じる(daw):
    """メニューは一時的な表示。
    決定: 未確認
    """
    open_bar(daw)
    daw.page.locator("#menubtn").click()
    daw.click((900, 600))
    assert not daw.page.locator("#menu").is_visible()


def test_メニューで曲を選ぶとその曲が開く(daw):
    """曲の切り替え。
    決定: AGENTS.md に記載
    """
    open_bar(daw, projects=[project(name="other")])
    daw.page.locator("#menubtn").click()
    daw.page.locator("#proj").select_option("other")
    daw.page.wait_for_timeout(200)
    assert daw.st("P", "x.name") == "other"


def test_曲を切り替える直前の編集も元の曲に保存される(daw):
    """自動保存の待ち時間があっても、編集は失われないはず。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    open_bar(daw, projects=[project(name="other")])
    daw.page.locator("#bpm").fill("150")
    daw.page.locator("#bpm").press("Enter")
    daw.page.locator("#menubtn").click()
    daw.page.locator("#proj").select_option("other")
    daw.page.wait_for_timeout(1200)
    assert daw.server.projects["song"]["bpm"] == 150


def test_新規の曲は入力した名前で保存される(daw):
    """ひな形から作る。
    決定: 未確認
    """
    open_bar(daw)
    daw.page.locator("#menubtn").click()
    daw.answers.append("fresh")
    daw.page.locator("#new").click()
    assert daw.saved("fresh")["name"] == "fresh"


def test_新規の曲で既にある名前を入れても上書きしない(daw):
    """別の曲を黙って消さない。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    open_bar(daw, projects=[project(melody(name="残すメロディ"), name="keep")])
    daw.page.locator("#menubtn").click()
    daw.answers.append("keep")
    daw.page.locator("#new").click()
    assert [t["name"] for t in daw.saved("keep")["tracks"]] == ["残すメロディ"]


def test_プリセット保存でいまの曲がプリセットになる(daw):
    """曲まるごとの保存。
    決定: AGENTS.md に記載
    """
    open_bar(daw)
    daw.page.locator("#menubtn").click()
    daw.answers.append("型A")
    daw.page.locator("#psave").click()
    daw.page.wait_for_timeout(200)
    assert daw.posts("/api/preset")[0]["preset"]["name"] == "型A"


def test_プリセットを選ぶと確認のうえで曲が置き換わる(daw):
    """曲名は変えずに、中身を入れ替える。
    決定: AGENTS.md に記載
    """
    preset = {"id": "p1", "name": "型A", "project": project(melody("solo_mel"), bpm=90) | {"bpm": 90}}
    open_bar(daw, presets=[preset])
    daw.page.locator("#menubtn").click()
    daw.page.locator("#preset").select_option("p1")
    assert daw.dialogs and daw.tids() == ["solo_mel"]
    assert daw.st("P", "[x.name, x.bpm]") == ["song", 90]


def test_昇順ボタンで種類ごとに名前順に並ぶ(daw):
    """ドラム→ベース→コード→メロディ→エフェクトの順を保つ。
    決定: AGENTS.md に記載
    """
    open_bar(daw, proj=project(melody("m", name="い"), melody("a", name="あ")))
    daw.page.locator("#menubtn").click()
    daw.page.locator("#sortasc").click()
    assert daw.tids() == ["a", "m"]


def test_ショートカット一覧が開く(daw):
    """操作の案内。
    決定: AGENTS.md に記載
    """
    open_bar(daw)
    daw.page.locator("#menubtn").click()
    daw.page.locator("#help").click()
    assert daw.page.locator(".ov").is_visible()


def test_新規の曲を作る直前の編集も元の曲に保存される(daw):
    """曲を切り替える操作は、どれも直前の編集を失わない。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    open_bar(daw)
    daw.page.locator("#bpm").fill("150")
    daw.page.locator("#bpm").press("Enter")
    daw.page.locator("#menubtn").click()
    daw.answers.append("fresh")
    daw.page.locator("#new").click()
    daw.page.wait_for_timeout(300)
    assert daw.server.projects["song"]["bpm"] == 150


def save_as(daw, name):
    daw.page.locator("#menubtn").click()
    daw.answers.append(name)
    daw.page.locator("#saveas").click()
    daw.page.wait_for_timeout(300)


def test_別名で保存すると複製ができて元の曲も残る(daw):
    """曲名の変更が改名になったので、複製はこの操作で行う。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    open_bar(daw)
    save_as(daw, "copy")
    assert sorted(daw.server.projects) == ["copy", "song"]
    assert daw.st("P", "x.name") == "copy"


def test_別名で保存で既にある名前を入れても上書きしない(daw):
    """別の曲を黙って消さない。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    open_bar(daw, projects=[project(melody(name="残すメロディ"), name="keep")])
    save_as(daw, "Keep")
    assert [t["name"] for t in daw.server.projects["keep"]["tracks"]] == ["残すメロディ"]
    assert daw.st("P", "x.name") == "song"


def play_from_bar_2(daw):
    """2 小節の曲を、2 小節目から再生する(1 小節がちょうど 1 秒)。"""
    open_bar(daw, proj=project(bars=2) | {"bpm": 240})
    daw.page.evaluate("() => { window.daw.s.cursor = 16; }")
    daw.page.locator("#play").click()
    daw.page.wait_for_timeout(200)


def test_途中から再生するときは繰り返しの頭も送る(daw):
    """2 周目から範囲全体にするために、範囲の頭を伝える。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    play_from_bar_2(daw)
    body = daw.posts("/api/play")[0]
    assert (body["start_cell"], body["end_cell"], body["loop_from"]) == (16, 32, 0)


def test_途中から再生したサイクルの2周目は範囲の頭へ戻る(daw):
    """繰り返すのは、再生位置の後ろだけでなく範囲全体。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    play_from_bar_2(daw)
    daw.page.wait_for_function("() => document.querySelector('#time').textContent.startsWith('1.')", timeout=3000)


def test_2周目でサイクルを切ると範囲の終わりまで鳴る(daw):
    """1 周目が短くても、今の周の終わりで止める。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    play_from_bar_2(daw)
    daw.page.wait_for_timeout(1600)
    daw.page.locator("#cycle").click()
    daw.page.wait_for_timeout(800)
    assert daw.st("playing") is True
    daw.page.wait_for_function("() => !window.daw.s.playing")
