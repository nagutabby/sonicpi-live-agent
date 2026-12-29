"""track-header: 選択、M・S、音量、パン、並べ替え、名前と削除。"""

from conftest import drum, melody, project, reverb, sidechain

C = "track-header"


def hd(daw, tid):
    return daw.page.locator(f'.hd[data-tid="{tid}"]')


def test_ヘッダをクリックするとトラックが選ばれる(daw):
    """下のエディタの対象になる。
    決定: 未確認
    """
    daw.open(project(), only=C)
    hd(daw, "mel").locator(".nm").click()
    assert daw.st("selId") == "mel"


def test_Mでミュートが入る(daw):
    """複数のトラックをミュートできる。
    決定: AGENTS.md に記載
    """
    daw.open(project(), only=C)
    hd(daw, "kick").locator("button.m").click()
    assert daw.track("kick")["mute"] is True


def test_Sを押すとそのトラックがソロになる(daw):
    """ソロは 1 つだけ。
    決定: AGENTS.md に記載
    """
    daw.open(project(), only=C)
    hd(daw, "mel").locator("button.s").click()
    assert [daw.track("kick").get("solo", False), daw.track("mel")["solo"]] == [False, True]


def test_ソロ中にほかのトラックのSを押すとソロが移る(daw):
    """ソロは 1 つのまま、解除せずに聴く相手を切り替えられる。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    daw.open(project(drum(solo=True), melody()), only=C)
    hd(daw, "mel").locator("button.s").click()
    assert [daw.track("kick")["solo"], daw.track("mel")["solo"]] == [False, True]


def test_ソロ中でもほかのトラックをミュートできる(daw):
    """ソロは聴き方の切り替えで、操作は制限しない。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    daw.open(project(drum(solo=True), melody()), only=C)
    hd(daw, "mel").locator("button.m").click()
    assert daw.track("mel")["mute"] is True


def test_ソロ中はソロでないトラックがグレーになる(daw):
    """グレーは「今は鳴らない」という印。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    daw.open(project(drum(solo=True), melody()), only=C)
    assert "gray" in hd(daw, "mel").get_attribute("class")


def test_フェーダーを0dBにするとampが1になる(daw):
    """表示は dB、保存は amp。
    決定: 未確認
    """
    daw.open(project(), only=C)
    hd(daw, "kick").locator("input[type=range]").fill("0")
    assert daw.track("kick")["voice"]["amp"] == 1


def test_画面を開いただけではampは変わらない(daw):
    """dB への変換で値が書き換わらない。
    決定: 未確認
    """
    p = project(drum())
    p["tracks"][0]["voice"]["amp"] = 0.04
    daw.open(p, only=C)
    assert daw.track("kick")["voice"]["amp"] == 0.04


def test_パンのつまみを上にドラッグすると右に寄る(daw):
    """つまみは上下のドラッグ。
    決定: 未確認
    """
    daw.open(project(), only=C)
    b = daw.box('.hd[data-tid="kick"] .knob')
    daw.drag((b["x"] + 14, b["y"] + 14), (b["x"] + 14, b["y"] - 26))
    assert daw.track("kick")["voice"]["pan"] == 0.5


def test_パンのつまみをダブルクリックすると中央に戻る(daw):
    """初期値に戻す操作。
    決定: 未確認
    """
    p = project(drum())
    p["tracks"][0]["voice"]["pan"] = -0.5
    daw.open(p, only=C)
    hd(daw, "kick").locator(".knob").dblclick()
    assert daw.track("kick")["voice"]["pan"] == 0


def test_番号をドラッグするとトラックが並び替わる(daw):
    """掛け順(fx)にも影響する。
    決定: AGENTS.md に記載
    """
    daw.open(project(), only=C)
    hd(daw, "mel").locator(".num").drag_to(hd(daw, "kick"))
    assert daw.tids() == ["mel", "kick"]


def test_2本指クリックでトラックのメニューが出る(daw):
    """名前の変更と削除。
    決定: 未確認
    """
    daw.open(project(), only=C)
    hd(daw, "kick").locator(".nm").click(button="right")
    assert daw.page.locator(".pop").get_by_role("button", name="トラックを削除").is_visible()


def test_名前をダブルクリックして変更できる(daw):
    """24 字まで。
    決定: 未確認
    """
    daw.open(project(), only=C)
    daw.answers.append("新しい名前")
    hd(daw, "kick").locator(".nm").dblclick()
    assert daw.track("kick")["name"] == "新しい名前"


def test_メニューの削除は確認のうえでトラックを消す(daw):
    """誤操作を防ぐ確認を出す。
    決定: 未確認
    """
    daw.open(project(), only=C)
    hd(daw, "kick").locator(".nm").click(button="right")
    daw.page.get_by_role("button", name="トラックを削除").click()
    assert daw.dialogs and daw.tids() == ["mel"]


def test_エフェクトのスライダーはかかり具合を変える(daw):
    """fx のトラックは mix。
    決定: AGENTS.md に記載
    """
    daw.open(project(melody(), reverb()), only=C)
    hd(daw, "verb").locator("input[type=range]").fill("0.8")
    assert daw.track("verb")["voice"]["mix"] == 0.8


def test_サイドチェインのスライダーは下げる深さを変える(daw):
    """サイドチェインは mix を持たない。
    決定: AGENTS.md に記載
    """
    daw.open(project(melody(), sidechain()), only=C)
    hd(daw, "sc").locator("input[type=range]").fill("0.3")
    assert daw.track("sc")["voice"]["params"]["depth"] == 0.3


def remove_track(daw, tid):
    hd(daw, tid).locator(".nm").click(button="right")
    daw.page.get_by_role("button", name="トラックを削除").click()


def test_対象を失うエフェクトは削除の確認で知らせてミュートする(daw):
    """対象が空のエフェクトは全トラックに掛かるので、そのまま残すと音が大きく変わる。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    daw.open(project(drum(), melody(), reverb(targets=("mel",))), only=C)
    remove_track(daw, "mel")
    assert "リバーブ" in daw.dialogs[0]
    assert daw.track("verb")["mute"] is True


def test_対象がほかに残るエフェクトはミュートしない(daw):
    """残りの対象には、そのまま掛かる。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    daw.open(project(drum(), melody(), reverb(targets=("kick", "mel"))), only=C)
    remove_track(daw, "mel")
    assert not daw.track("verb").get("mute")
    assert daw.track("verb")["targets"] == ["kick"]
