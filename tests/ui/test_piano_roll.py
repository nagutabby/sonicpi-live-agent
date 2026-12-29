"""piano-roll: 音程のある音の編集。"""

from conftest import melody, project

C = "piano-roll"


def open_roll(daw, notes=((0, "c5", 1), (1, "eb5", 1), (2, "g5", 1))):
    daw.open(project(melody(notes=notes)), only=C, track="mel")


def empty_right_of(daw, i, beats=2):
    x, y = daw.note(i, dx=1.0)
    return x + beats * 4 * daw.rcw(), y


def test_選択モードで空白をクリックしても音は増えない(daw):
    """ピアノロールもドラムと同じ作法。
    決定: ユーザー
    """
    open_roll(daw)
    daw.click(empty_right_of(daw, 2))
    assert len(daw.notes()) == 3


def test_選択モードで音をクリックするとその音だけが選ばれる(daw):
    """クリックは選択で、削除しない。
    決定: ユーザー
    """
    open_roll(daw)
    daw.click(daw.note(1))
    assert daw.selected_notes() == 1
    assert len(daw.notes()) == 3


def test_シフトクリックで選択に音が追加される(daw):
    """1 つずつ選び足す。
    決定: AGENTS.md に記載
    """
    open_roll(daw)
    daw.click(daw.note(0))
    daw.click(daw.note(1), "Shift")
    assert daw.selected_notes() == 2


def test_音を右へドラッグすると開始位置が変わる(daw):
    """横の移動はスナップの単位。
    決定: 未確認
    """
    open_roll(daw)
    x, y = daw.note(1)
    daw.drag((x, y), (x + 2 * daw.rcw(), y))
    assert daw.notes()[1][:2] == [1.5, "eb5"]


def test_音を上へドラッグすると音の高さが変わる(daw):
    """縦の移動は半音単位。
    決定: 未確認
    """
    open_roll(daw)
    x, y = daw.note(0)
    daw.drag((x, y), (x, y - 28))
    assert daw.notes()[0][1] == "d5"


def test_音の高さだけを変えても細かい位置のずれは保たれる(daw):
    """位置は 0.125 拍刻みで書ける。高さの変更で、タイミングは変わらないはず。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    open_roll(daw, notes=((0.125, "c5", 1),))
    x, y = daw.note(0)
    daw.drag((x, y), (x, y - 14))
    assert daw.notes()[0] == [0.125, "cs5", 1]


def test_右端をドラッグすると長さが変わる(daw):
    """右端はつかみしろで、移動ではなく長さの変更。
    決定: 未確認
    """
    open_roll(daw)
    x, y = daw.note(2, dx=1.0)
    daw.drag((x - 3, y), (x - 3 + 4 * daw.rcw(), y))
    assert daw.notes()[2] == [2, "g5", 2]


def test_選択モードで空白からドラッグすると囲んだ音が選ばれる(daw):
    """四角く囲んで選ぶ。
    決定: ユーザー
    """
    open_roll(daw)
    a = daw.note(1, dx=0)
    daw.drag((a[0] - 6, a[1] + 40), (a[0] + 5 * daw.rcw(), a[1] - 60))
    assert daw.selected_notes() >= 1


def test_鉛筆モードで空白をクリックすると音が置かれる(daw):
    """鉛筆は音を置くモード。
    決定: ユーザー
    """
    open_roll(daw)
    daw.use_tool("pencil")
    daw.click(empty_right_of(daw, 2, beats=1))
    assert len(daw.notes()) == 4


def test_鉛筆モードで音をクリックしても消えない(daw):
    """置く操作で、今ある音は消さない。
    決定: ユーザー
    """
    open_roll(daw)
    daw.use_tool("pencil")
    daw.click(daw.note(1))
    assert len(daw.notes()) == 3


def test_2本指クリックで指した音が消える(daw):
    """右クリックは削除。
    決定: ユーザー
    """
    open_roll(daw)
    daw.click(daw.note(1), button="right")
    assert [n[1] for n in daw.notes()] == ["c5", "g5"]


def test_音をダブルクリックすると消える(daw):
    """ピアノロールだけの削除操作(ドラムにはない)。
    決定: 未確認
    """
    open_roll(daw)
    daw.page.mouse.dblclick(*daw.note(1))
    assert [n[1] for n in daw.notes()] == ["c5", "g5"]


def test_Deleteキーで選んだ音が消える(daw):
    """キーボードでの削除。
    決定: AGENTS.md に記載
    """
    open_roll(daw)
    daw.click(daw.note(0))
    daw.press("Delete")
    assert [n[1] for n in daw.notes()] == ["eb5", "g5"]


def test_コマンドAですべての音が選ばれる(daw):
    """そのトラックの全選択。
    決定: AGENTS.md に記載
    """
    open_roll(daw)
    daw.press("Meta+a")
    assert daw.selected_notes() == 3


def test_右矢印キーで選んだ音が後ろへ動く(daw):
    """スナップの単位ぶん動かす。
    決定: AGENTS.md に記載
    """
    open_roll(daw)
    daw.click(daw.note(0))
    daw.press("ArrowRight")
    assert daw.notes()[0][0] == 0.25


def test_シフト上矢印キーで1オクターブ上がる(daw):
    """⇧ を足すと 12 半音。
    決定: AGENTS.md に記載
    """
    open_roll(daw)
    daw.click(daw.note(0))
    daw.press("Shift+ArrowUp")
    assert "c6" in [n[1] for n in daw.notes()]


def test_コマンドDで選んだ音がすぐ後ろに複製される(daw):
    """選んだ範囲の長さだけ後ろに置く。
    決定: AGENTS.md に記載
    """
    open_roll(daw)
    daw.click(daw.note(0))
    daw.press("Meta+d")
    assert [1, "c5", 1] in daw.notes()


def test_コピーして貼り付けると再生位置に音が置かれる(daw):
    """⌘C ⌘V。貼り付け先は再生位置。
    決定: AGENTS.md に記載
    """
    open_roll(daw, notes=((1, "c5", 1),))
    daw.click(daw.note(0))
    daw.press("Meta+c")
    daw.press("Meta+v")
    assert [0, "c5", 1] in daw.notes()


def test_同じ場所に2回貼り付けても音は二重にならない(daw):
    """見えない重なりは作らない。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    open_roll(daw, notes=((1, "c5", 1),))
    daw.click(daw.note(0))
    daw.press("Meta+c")
    daw.press("Meta+v")
    daw.press("Meta+v")
    assert daw.notes().count([0, "c5", 1]) == 1


def test_鍵盤をクリックしても曲は変わらない(daw):
    """鍵盤は試し聴き。
    決定: 未確認
    """
    open_roll(daw)
    daw.click(daw.note(0, dx=0))
    daw.page.locator("#roll .key").filter(has_text="C5").click()
    assert len(daw.notes()) == 3


def test_音の上をスクロールしても強さは変わらない(daw):
    """移動のつもりの操作で曲を変えない。
    決定: ユーザー
    """
    open_roll(daw)
    daw.scroll(daw.note(0), 0, 80)
    assert daw.track("mel")["notes"][0][3] == 80


def test_オプションを押してスクロールすると強さが1段変わる(daw):
    """⌥ を押したときだけ変える。
    決定: ユーザー
    """
    open_roll(daw)
    daw.scroll(daw.note(0), 0, -60, "Alt")
    assert daw.track("mel")["notes"][0][3] == 90


def test_選択中の音を2本指クリックすると選択ごと消える(daw):
    """D キーと同じ規則にする。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    open_roll(daw)
    daw.click(daw.note(0))
    daw.click(daw.note(1), "Shift")
    daw.click(daw.note(1), button="right")
    assert [n[1] for n in daw.notes()] == ["g5"]


def test_選んでいない音を2本指クリックするとその1音だけが消える(daw):
    """指した音が選択の外なら、選択は消さない。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    open_roll(daw)
    daw.click(daw.note(0))
    daw.click(daw.note(2), button="right")
    assert [n[1] for n in daw.notes()] == ["c5", "eb5"]


def test_矢印キーは同じ場所に音があると飛び越える(daw):
    """音を重ねず、消しもしない。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    open_roll(daw, notes=((0, "c5", 1), (0, "cs5", 1)))
    daw.click(daw.note(0))
    before = sorted(n[1] for n in daw.notes())
    daw.press("ArrowUp" if daw.st("nsel", "[...x][0][1]") == "c5" else "ArrowDown")
    assert sorted(n[1] for n in daw.notes()) in (["cs5", "d5"], ["b4", "c5"])
    assert before == ["c5", "cs5"]


def test_ドラッグした音はほかの音の上には重ならない(daw):
    """ドラムと同じく、重なる位置へは動かさない。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    open_roll(daw, notes=((0, "c5", 1), (2, "c5", 1)))
    x, y = daw.note(0)
    daw.drag((x, y), (x + 8 * daw.rcw(), y))
    assert sorted(n[0] for n in daw.notes()) != [2, 2]
    assert len(daw.notes()) == 2


def test_鉛筆で同じ開始位置と高さには音を二重に置かない(daw):
    """粗いスナップでは、音の後ろをクリックしても開始位置が同じになる。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    open_roll(daw, notes=((0, "c5", 0.25),))
    daw.use_tool("pencil")
    daw.page.evaluate("() => { window.daw.s.snapC = 4; }")
    x, y = daw.note(0)
    daw.click((x + 2 * daw.rcw(), y))
    assert daw.notes() == [[0, "c5", 0.25]]
