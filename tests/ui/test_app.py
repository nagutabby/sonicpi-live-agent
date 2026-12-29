"""app: 部品をまたぐ動き(全体のキー操作、削除の D キー、元に戻す、拡大、部品どうしの反映)。"""

import daw_codegen as codegen
from conftest import drum, melody, project, reverb

# ---- キー操作


def test_Tで道具が切り替わる(daw):
    """左手だけで切り替える。
    決定: ユーザー
    """
    daw.open()
    daw.press("t")
    assert daw.st("tool") == "pencil"


def test_スペースで再生が始まる(daw):
    """再生と停止のキー。
    決定: AGENTS.md に記載
    """
    daw.open()
    daw.press("Space")
    daw.page.wait_for_timeout(200)
    assert daw.posts("/api/play")


def test_音量を調整した直後でもスペースで再生できる(daw):
    """入力欄に文字を打っているとき以外、ショートカットは効くはず。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open()
    daw.page.locator('.hd[data-tid="kick"] input[type=range]').click()
    daw.press("Space")
    daw.page.wait_for_timeout(200)
    assert daw.posts("/api/play")


def test_Cでサイクルが切り替わる(daw):
    """繰り返しの入り切り。
    決定: 未確認
    """
    daw.open()
    daw.press("c")
    assert daw.page.locator("#loop").is_checked() is False


def test_Returnで先頭へ戻る(daw):
    """頭出し。
    決定: 未確認
    """
    daw.open()
    daw.page.locator(".rr .bn").nth(2).click()
    daw.page.evaluate("() => document.activeElement.blur()")
    daw.press("Enter")
    assert daw.st("cursor") == 0


def test_Eで下のエディタが隠れる(daw):
    """F でも同じ。
    決定: 未確認
    """
    daw.open()
    daw.press("e")
    assert daw.page.evaluate("() => document.body.classList.contains('fs')")


def test_Escで音の選択が解除される(daw):
    """選択を外すキー。
    決定: AGENTS.md に記載
    """
    daw.open()
    daw.click(daw.cell("kick", 0))
    daw.press("Escape")
    assert daw.selected_hits() == []


def test_Escでショートカット一覧が閉じる(daw):
    """重ねて出た画面は Esc で閉じる。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open()
    daw.page.locator("#menubtn").click()
    daw.page.locator("#help").click()
    daw.press("Escape")
    assert daw.page.locator(".ov").count() == 0


def test_ダイアログを開いている間は後ろの曲が変わらない(daw):
    """前面の画面だけが操作を受ける。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open()
    daw.click(daw.cell("kick", 0))
    daw.page.locator("#menubtn").click()
    daw.page.locator("#help").click()
    daw.press("Delete")
    assert daw.hits() == [0, 1, 2, 3]


# ---- D キー


def test_Dでポインタの下の音が消える(daw):
    """選ばずに消せる。
    決定: ユーザー
    """
    daw.open()
    daw.hover(daw.cell("kick", 4))
    daw.press("d")
    assert daw.hits() == [0, 2, 3]


def test_Dは指している音を選択より優先する(daw):
    """置いた直後の自動選択が、意図せず消えないようにする。
    決定: 未確認(提案から変えた点)
    """
    daw.open()
    daw.click(daw.cell("kick", 0))
    daw.hover(daw.cell("kick", 4))
    daw.press("d")
    assert daw.hits() == [0, 2, 3]


def test_ポインタの下に音がなければDは選択中の音を消す(daw):
    """キーだけでも消せる。
    決定: ユーザー
    """
    daw.open()
    daw.click(daw.cell("kick", 0))
    daw.hover(daw.cell("kick", 40))
    daw.press("d")
    assert daw.hits() == [1, 2, 3]


def test_Dを押したままなぞると通った音が消える(daw):
    """クリックなしでまとめて消す。
    決定: ユーザー
    """
    daw.open()
    daw.hover(daw.cell("kick", 2, dy=0.1))
    daw.page.keyboard.down("d")
    daw.hover(daw.cell("kick", 2))
    daw.hover(daw.cell("kick", 14))
    daw.page.keyboard.up("d")
    assert daw.hits() == [0]


def test_なぞって消した分は1回の元に戻すで全部戻る(daw):
    """1 回の押下が 1 つの操作。
    決定: 未確認
    """
    daw.open()
    daw.hover(daw.cell("kick", 0))
    daw.page.keyboard.down("d")
    daw.page.wait_for_timeout(700)
    daw.hover(daw.cell("kick", 14))
    daw.page.keyboard.up("d")
    daw.press("Meta+z")
    assert daw.hits() == [0, 1, 2, 3]


# ---- 元に戻す


def test_コマンドZで直前の操作が戻る(daw):
    """曲全体の取り消し。
    決定: AGENTS.md に記載
    """
    daw.open()
    daw.click(daw.cell("kick", 0), button="right")
    daw.press("Meta+z")
    assert daw.hits() == [0, 1, 2, 3]


def test_コマンドシフトZでやり直せる(daw):
    """戻しすぎたら進める。
    決定: AGENTS.md に記載
    """
    daw.open()
    daw.click(daw.cell("kick", 0), button="right")
    daw.press("Meta+z")
    daw.press("Meta+Shift+z")
    assert daw.hits() == [1, 2, 3]


def test_すばやく2回操作しても元に戻すのは1つずつ(daw):
    """まとめるのはドラッグなど 1 つの操作の中だけにするべき。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open()
    daw.click(daw.cell("kick", 0), button="right")
    daw.click(daw.cell("kick", 4), button="right")
    daw.press("Meta+z")
    assert daw.hits() == [1, 2, 3]


# ---- 小節のコピー


def test_小節をコピーして別の小節に貼り付ける(daw):
    """⌘+クリックで選んで ⌘C ⌘V。
    決定: AGENTS.md に記載
    """
    daw.open()
    daw.page.locator(".rr .bn").nth(0).click(modifiers=["Meta"])
    daw.press("Meta+c")
    daw.page.locator(".rr .bn").nth(1).click()
    daw.press("Meta+v")
    assert daw.hits() == [0, 1, 2, 3, 4, 5, 6, 7]


def test_音を選んだあとでも小節を選んでコピーすれば小節がコピーされる(daw):
    """後から選んだものがコピーの対象。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open(track="mel")
    daw.click(daw.note(0))
    daw.page.locator(".rr .bn").nth(0).click(modifiers=["Meta"])
    daw.press("Meta+c")
    assert daw.st("lastCopy") == "bars"


def test_種類の違うトラックに貼ると貼れないと知らせる(daw):
    """起きていないことを成功と言わない。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open()
    daw.click(daw.cell("kick", 1), "Meta")
    daw.press("Meta+c")
    daw.page.locator('.lane[data-tid="mel"]').click(modifiers=["Meta"], position={"x": 5, "y": 20})
    daw.press("Meta+v")
    assert "貼り付けました" not in daw.page.locator("#msg").text_content()


def test_ドラムの音もコマンドDで複製できる(daw):
    """ピアノロールと同じ操作がドラムでも使えるはず。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open(project(drum(hits=(0,))))
    daw.click(daw.cell("kick", 0))
    daw.press("Meta+d")
    assert len(daw.hits()) == 2


def test_ほかのトラックを選ぶと前の音の選択は解除される(daw):
    """削除の対象は、いま扱っているトラックだけ。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open()
    daw.click(daw.cell("kick", 0))
    daw.select_track("mel")
    daw.press("Delete")
    assert daw.hits() == [0, 1, 2, 3]


# ---- 部品どうしの反映


def test_左の定位を変えるとヘッダのつまみも変わる(daw):
    """同じ値を表す 2 か所は一致するはず。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open(track="mel")
    daw.page.locator(".settings label").filter(has_text="定位 pan").locator("input").fill("1")
    assert "1" in daw.page.locator('.hd[data-tid="mel"] .knob').get_attribute("title").split("。")[0]


def test_鳴るトラックはグレーにならない(daw):
    """画面の見た目と、実際に鳴る音は一致するはず。ソロはミュートより優先して鳴る。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    daw.open(project(drum(mute=True), melody()))
    daw.page.locator('.hd[data-tid="kick"] button.s').click()
    assert "live_loop :kick" in codegen.generate(daw.st("P"))
    assert "gray" not in daw.page.locator('.hd[data-tid="kick"]').get_attribute("class")


def test_ソロ中もほかのトラックに音を置ける(daw):
    """ソロで聴きながら、ほかのパートも直せる。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    daw.open()
    daw.page.locator('.hd[data-tid="mel"] button.s').click()
    daw.use_tool("pencil")
    daw.click(daw.cell("kick", 2, dy=0.9))
    assert daw.hits() == [0, 0.5, 1, 2, 3]


def test_対象を消したエフェクトは全トラックに掛からない(daw):
    """空の対象は「全トラック」の意味なので、削除で空になってはいけない。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    daw.open(project(drum(), melody(), reverb(targets=("mel",))))
    daw.page.locator('.hd[data-tid="mel"] .nm').click(button="right")
    daw.page.get_by_role("button", name="トラックを削除").click()
    assert "with_fx :reverb" not in codegen.generate(daw.saved())


# ---- 拡大


def test_ピンチで横に拡大する(daw):
    """トラックパッドの標準の操作(ブラウザには Ctrl+ホイールとして届く)。
    決定: ユーザー
    """
    daw.open()
    before = daw.cw()
    for _ in range(4):
        daw.scroll(daw.cell("kick", 8), 0, -10, "Control")
    assert daw.cw() > before


def test_ピンチはピアノロールも拡大する(daw):
    """以前は幅が変わらない不具合があった。
    決定: ユーザー
    """
    daw.open(track="mel")
    before = daw.rcw()
    b = daw.box("#roll")
    for _ in range(4):
        daw.scroll((b["x"] + 300, b["y"] + 60), 0, -10, "Control")
    assert daw.rcw() > before


# ---- 録画


def test_録画用のURLは自動で再生して終了を知らせる(daw):
    """record_video.py はページの題名で開始と終了を知る。
    決定: AGENTS.md に記載
    """
    p = project(bars=1)
    p["bpm"] = 240
    daw.open(p, query="?rec=1&project=song&bar=0&bars=1")
    daw.page.wait_for_function("() => document.title === 'REC_PLAYING'")
    daw.page.wait_for_function("() => document.title === 'REC_END'")


def test_ダイアログを開いている間はDキーでも後ろの曲が変わらない(daw):
    """前面の画面だけが操作を受ける。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open()
    daw.hover(daw.cell("kick", 0))
    xy = daw.cell("kick", 0)
    daw.page.locator("#menubtn").click()
    daw.page.locator("#help").click()
    daw.hover(xy)
    daw.press("d")
    assert daw.hits() == [0, 1, 2, 3]


def test_ダイアログを開いている間はスペースで再生しない(daw):
    """後ろの画面のショートカットは効かない。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open()
    daw.page.locator("#menubtn").click()
    daw.page.locator("#help").click()
    daw.press("Space")
    daw.page.wait_for_timeout(200)
    assert not daw.posts("/api/play")


def test_Escでstemの編集画面が閉じる(daw):
    """重ねて出た画面は、入力欄にいても Esc で閉じる。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open()
    daw.page.locator("#tabs button").nth(1).click()
    daw.page.get_by_role("button", name="＋ 新しい stem を作る").click()
    daw.page.locator(".ovp input[type=text]").first.click()
    daw.press("Escape")
    assert daw.page.locator(".ov").count() == 0


def test_選択欄で選んだ直後でもTで道具が切り替わる(daw):
    """選び終わった欄は、キー入力を受け続けない。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open()
    daw.page.locator("#snap").focus()
    daw.page.locator("#snap").select_option("4")
    daw.press("t")
    assert daw.st("tool") == "pencil"


def test_ドラムの複数の音の複製は次の拍にそろう(daw):
    """選んだ範囲の長さを拍に切り上げて後ろに置くので、拍からずれない。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open(project(drum(hits=(0, 1, 2, 3))))
    daw.click(daw.cell("kick", 0))
    daw.press("Meta+a")
    daw.press("Meta+d")
    assert daw.hits() == [0, 1, 2, 3, 4, 5, 6, 7]


def test_ドラムの複製は音がある場所を上書きしない(daw):
    """今ある音を黙って消さない。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open(project(drum(hits=(0, 1))))
    daw.click(daw.cell("kick", 0))
    daw.press("Meta+d")
    assert daw.hits() == [0, 1]


def test_左のかかり具合を変えるとヘッダのスライダーも変わる(daw):
    """同じ値を表す 2 か所は一致する。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open(project(melody(), reverb()))
    daw.select_track("verb")
    daw.page.locator(".settings label").filter(has_text="かかり具合 mix").locator("input").fill("0.9")
    assert daw.page.locator('.hd[data-tid="verb"] input[type=range]').input_value() == "0.9"


def test_チェックを触った直後のスペースは再生してチェックは変わらない(daw):
    """チェックボックスの操作ではなく、再生のキーとして受ける。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open(project(drum(), melody(), reverb(targets=("kick", "mel"))))
    daw.select_track("verb")
    daw.page.locator(".settings label").filter(has_text="キック").locator("input").click()
    daw.press("Space")
    daw.page.wait_for_timeout(200)
    assert daw.posts("/api/play")
    assert daw.track("verb")["targets"] == ["mel"]


def test_スライダーを触った直後の矢印キーは音を動かさない(daw):
    """矢印キーは、触っているスライダーの調整に使う。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open(track="mel")
    daw.click(daw.note(0))
    daw.page.locator(".settings label").filter(has_text="明るさ cutoff").locator("input").focus()
    daw.press("ArrowRight")
    assert daw.notes()[0][0] == 0
