"""inspector: 選んだトラックの音色・音量・パン・エフェクトの設定。"""

from conftest import drum, melody, project, reverb

C = "inspector"


def slider(daw, label):
    return daw.page.locator(".settings label").filter(has_text=label).locator("input")


def open_mel(daw):
    daw.open(project(drum(), melody()), only=C, track="mel")


def test_音色を選び直せる(daw):
    """検索・分類つきの一覧から選ぶ。
    決定: AGENTS.md に記載
    """
    open_mel(daw)
    daw.page.get_by_title("音色を選ぶ").click()
    daw.page.locator(".spop input").fill("tb303")
    daw.page.locator(".spop .srow").first.click()
    assert daw.track("mel")["voice"]["name"] == "tb303"


def test_定位のスライダーでパンが変わる(daw):
    """-1〜1。
    決定: AGENTS.md に記載
    """
    open_mel(daw)
    slider(daw, "定位 pan").fill("0.5")
    assert daw.track("mel")["voice"]["pan"] == 0.5


def test_明るさのスライダーでcutoffが変わる(daw):
    """20〜130。
    決定: AGENTS.md に記載
    """
    open_mel(daw)
    slider(daw, "明るさ cutoff").fill("70")
    assert daw.track("mel")["voice"]["cutoff"] == 70


def test_音の形を選べる(daw):
    """立ち上がりと余韻の型。
    決定: AGENTS.md に記載
    """
    open_mel(daw)
    daw.page.locator(".settings label").filter(has_text="音の形").locator("select").select_option("pad")
    assert daw.track("mel")["voice"]["env"] == "pad"


def test_色を変えるとトラックの色になる(daw):
    """見分けるための色。
    決定: AGENTS.md に記載
    """
    open_mel(daw)
    daw.page.locator(".settings input[type=color]").fill("#00ff00")
    assert daw.track("mel")["color"] == "#00ff00"


def test_エフェクトの対象を外すと一覧から消える(daw):
    """掛ける相手を選ぶ。
    決定: AGENTS.md に記載
    """
    daw.open(project(drum(), melody(), reverb(targets=("kick", "mel"))), only=C, track="verb")
    daw.page.locator(".settings label").filter(has_text="キック").locator("input").uncheck()
    assert daw.track("verb")["targets"] == ["mel"]


def test_エフェクトの種類を変えるとパラメータも初期値になる(daw):
    """種類ごとに項目が違う。
    決定: 未確認
    """
    daw.open(project(melody(), reverb()), only=C, track="verb")
    daw.page.locator(".settings label").filter(has_text="エフェクト").locator("select").select_option("echo")
    assert daw.track("verb")["voice"]["name"] == "echo"
    assert "phase" in daw.track("verb")["voice"]["params"]
