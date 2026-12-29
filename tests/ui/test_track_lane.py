"""track-lane: タイムライン上のドラム・サイドチェインの音の編集。"""

from conftest import drum, melody, project, sidechain

C = "track-lane"


def open_lane(daw, *tracks):
    daw.open(project(*(tracks or (drum(), melody()))), only=C, track=None)


def test_選択モードで空白をクリックしても音は増えない(daw):
    """選択モードは今ある音を直すモードで、空白のクリックは何も置かない。
    決定: ユーザー(鉛筆モードと選択モードを分ける)
    """
    open_lane(daw)
    daw.click(daw.cell("kick", 2))
    assert daw.hits() == [0, 1, 2, 3]


def test_選択モードで音をクリックすると選ばれて消えない(daw):
    """クリックは選択。以前の「もう一度クリックで消す」は廃止した。
    決定: ユーザー
    """
    open_lane(daw)
    daw.click(daw.cell("kick", 0))
    assert daw.selected_hits() == [0]
    assert daw.hits() == [0, 1, 2, 3]


def test_シフトクリックで選択に音が追加される(daw):
    """複数の音を 1 つずつ選び足せる。
    決定: 未確認
    """
    open_lane(daw)
    daw.click(daw.cell("kick", 0))
    daw.click(daw.cell("kick", 4), "Shift")
    assert daw.selected_hits() == [0, 1]


def test_選択モードで空白からドラッグすると囲んだ音が選ばれる(daw):
    """レーンの中を横にドラッグして、範囲内の音をまとめて選ぶ。
    決定: ユーザー(選択モードの操作)
    """
    open_lane(daw)
    daw.drag(daw.cell("kick", 2, dy=0.9), daw.cell("kick", 9, dy=0.9))
    assert daw.selected_hits() == [1, 2]


def test_空白をクリックすると選択が解除される(daw):
    """何もない所のクリックで、選択を外す。
    決定: 未確認
    """
    open_lane(daw)
    daw.click(daw.cell("kick", 0))
    daw.click(daw.cell("kick", 2))
    assert daw.selected_hits() == []


def test_音をドラッグすると位置が変わる(daw):
    """ドラッグした分だけ、16 分の単位で移動する。
    決定: 未確認
    """
    open_lane(daw)
    daw.drag(daw.cell("kick", 0), daw.cell("kick", 2))
    assert daw.hits() == [0.5, 1, 2, 3]


def test_選んだ複数の音はまとめて移動する(daw):
    """選択中の音の 1 つをドラッグすると、間隔を保って全部動く。
    決定: 未確認
    """
    open_lane(daw)
    daw.click(daw.cell("kick", 8))
    daw.click(daw.cell("kick", 12), "Shift")
    daw.drag(daw.cell("kick", 12), daw.cell("kick", 14))
    assert daw.hits() == [0, 1, 2.5, 3.5]


def test_ドラッグした音はほかの音の手前で止まる(daw):
    """ドラムの 1 トラックでは、音は重ならない。
    決定: 未確認
    """
    open_lane(daw)
    daw.drag(daw.cell("kick", 0), daw.cell("kick", 4))
    assert daw.hits() == [0.75, 1, 2, 3]


def test_マスの境目で指がわずかに揺れても音は動かない(daw):
    """移動は押した位置からの距離で決め、半マス未満の揺れは無視する。
    決定: ユーザー(トラックパッドで操作しやすく)
    """
    open_lane(daw)
    x, y = daw.cell("kick", 4)
    daw.drag((x + daw.cw() / 2 - 2, y), (x + daw.cw() / 2, y))
    assert daw.hits() == [0, 1, 2, 3]


def test_右端のすぐ外側からドラッグすると長さが変わる(daw):
    """選択モードでは、音の外側 8px もつかみしろにする。
    決定: ユーザー(トラックパッド対応)
    """
    open_lane(daw, drum(hits=(0, 2)))
    b = daw.box('.lane[data-tid="kick"] .sn', 1)
    start = (b["x"] + b["width"] + 5, b["y"] + b["height"] / 2)
    daw.drag(start, (start[0] + 2 * daw.cw(), start[1]))
    assert daw.track("kick")["hits"][1][2] == 0.75


def test_鉛筆モードで空白をクリックすると音が置かれる(daw):
    """鉛筆は音を置くモード。
    決定: ユーザー
    """
    open_lane(daw)
    daw.use_tool("pencil")
    daw.click(daw.cell("kick", 2, dy=0.9))
    assert daw.hits() == [0, 0.5, 1, 2, 3]


def test_鉛筆モードで押したまま右へドラッグすると長い音が置かれる(daw):
    """置くときに長さを決められる。
    決定: 未確認
    """
    open_lane(daw, drum(hits=()))
    daw.use_tool("pencil")
    daw.drag(daw.cell("kick", 0), daw.cell("kick", 3))
    assert daw.track("kick")["hits"] == [[0, 60, 1]]


def test_鉛筆モードで音をクリックしても消えない(daw):
    """削除は専用の操作にし、置く操作と混ぜない。
    決定: ユーザー
    """
    open_lane(daw)
    daw.use_tool("pencil")
    daw.click(daw.cell("kick", 0))
    assert daw.hits() == [0, 1, 2, 3]


def test_鉛筆モードでシフトドラッグすると範囲選択になる(daw):
    """鉛筆のままでも、まとめて選べる。
    決定: 未確認
    """
    open_lane(daw)
    daw.use_tool("pencil")
    daw.drag(daw.cell("kick", 2, dy=0.9), daw.cell("kick", 9, dy=0.9), "Shift")
    assert daw.selected_hits() == [1, 2]
    assert daw.hits() == [0, 1, 2, 3]


def test_2本指クリックで指した音が消える(daw):
    """右クリック(2 本指クリック)は削除。
    決定: ユーザー(削除の改善)
    """
    open_lane(daw)
    daw.click(daw.cell("kick", 4), button="right")
    assert daw.hits() == [0, 2, 3]


def test_選択中の音を2本指クリックすると選択ごと消える(daw):
    """D キーと同じ規則にする。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    open_lane(daw)
    daw.click(daw.cell("kick", 0))
    daw.click(daw.cell("kick", 4), "Shift")
    daw.click(daw.cell("kick", 4), button="right")
    assert daw.hits() == [2, 3]


def test_選んでいない音を2本指クリックするとその1音だけが消える(daw):
    """指した音が選択の外なら、選択は消さない。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    open_lane(daw)
    daw.click(daw.cell("kick", 0))
    daw.click(daw.cell("kick", 8), button="right")
    assert daw.hits() == [0, 1, 3]


def test_音をダブルクリックすると消える(daw):
    """ピアノロールと同じ削除の操作。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    open_lane(daw)
    daw.page.mouse.dblclick(*daw.cell("kick", 4))
    daw.page.wait_for_timeout(50)
    assert daw.hits() == [0, 2, 3]


def test_選んでいないトラックの音もダブルクリックで消える(daw):
    """1 回目のクリックでトラックが選ばれても、2 回目で消える。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    open_lane(daw, drum(), drum("snare", hits=(1, 3), name="スネア"))
    daw.page.mouse.dblclick(*daw.cell("snare", 4))
    daw.page.wait_for_timeout(50)
    assert daw.hits("snare") == [3]


def test_Deleteキーで選んだ音が消える(daw):
    """キーボードの Delete でも削除できる。
    決定: 未確認
    """
    open_lane(daw)
    daw.click(daw.cell("kick", 0))
    daw.press("Delete")
    assert daw.hits() == [1, 2, 3]


def test_右矢印キーで選んだ音が後ろへ動く(daw):
    """スナップの単位ぶん動かす。
    決定: AGENTS.md に記載
    """
    open_lane(daw)
    daw.click(daw.cell("kick", 0))
    daw.press("ArrowRight")
    assert daw.hits() == [0.25, 1, 2, 3]


def test_コマンドAでそのトラックの音がすべて選ばれる(daw):
    """選択中のドラムトラックの全選択。
    決定: 未確認
    """
    open_lane(daw)
    daw.click(daw.cell("kick", 0))
    daw.press("Meta+a")
    assert daw.selected_hits() == [0, 1, 2, 3]


def test_サイドチェインは鉛筆で下げる位置を置ける(daw):
    """サイドチェインのレーンも、ドラムと同じ作法で編集する。
    決定: 未確認
    """
    open_lane(daw, sidechain(), melody())
    daw.use_tool("pencil")
    daw.click(daw.cell("sc", 8))
    assert daw.track("sc")["steps"][8] == "X"


def test_コマンドクリックでそのトラックの小節が選ばれる(daw):
    """トラックの行での ⌘+クリックは、そのトラックの小節の選択。
    決定: AGENTS.md に記載
    """
    open_lane(daw)
    daw.click(daw.cell("kick", 17), "Meta")
    assert daw.st("bsel", "[x.track, [...x.bars]]") == ["kick", [1]]


def test_音の上を2本指スクロールしても強さは変わらない(daw):
    """画面の移動のつもりの操作で、曲が変わらないようにする。
    決定: ユーザー
    """
    open_lane(daw)
    daw.scroll(daw.cell("kick", 0), 0, 80)
    daw.scroll(daw.cell("kick", 0), 80, 0)
    assert daw.track("kick")["hits"][0][1] == 100


def test_オプションを押してスクロールすると強さが1段変わる(daw):
    """⌥ を押したときだけ、ベロシティを 10 刻みで変える。
    決定: ユーザー
    """
    open_lane(daw)
    daw.scroll(daw.cell("kick", 0), 0, 60, "Alt")
    assert daw.track("kick")["hits"][0][1] == 90
