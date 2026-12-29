"""ruler: 小節番号、再生位置、セクション名、ループ範囲、小節の増減。"""

from conftest import drum, melody, project

C = "ruler"


def bar(daw, i):
    return daw.page.locator(".rr .bn").nth(i)


def test_小節をクリックすると再生位置が移る(daw):
    """ルーラーは頭出し。
    決定: AGENTS.md に記載
    """
    daw.open(project(), only=C)
    bar(daw, 2).click()
    assert daw.st("cursor") == 32


def test_コマンドクリックで複数の小節が選ばれる(daw):
    """全トラックの小節の選択。
    決定: AGENTS.md に記載
    """
    daw.open(project(), only=C)
    bar(daw, 0).click(modifiers=["Meta"])
    bar(daw, 2).click(modifiers=["Meta"])
    assert daw.st("bsel", "[...x.bars].sort()") == [0, 2]


def test_シフトクリック2回でループ範囲ができる(daw):
    """両端の小節を選ぶ。
    決定: AGENTS.md に記載
    """
    daw.open(project(), only=C)
    bar(daw, 1).click(modifiers=["Shift"])
    bar(daw, 2).click(modifiers=["Shift"])
    assert daw.st("loopR") == {"a": 1, "b": 2}


def test_ダブルクリックでセクション名を付ける(daw):
    """曲の構成の目印。
    決定: AGENTS.md に記載
    """
    daw.open(project(), only=C)
    daw.answers.append("サビ")
    bar(daw, 2).dblclick()
    assert daw.st("P", "x.markers") == [{"bar": 2, "name": "サビ"}]


def test_セクション名を空にすると消える(daw):
    """空の入力は削除。
    決定: AGENTS.md に記載
    """
    daw.open(project(markers=[{"bar": 0, "name": "A"}]), only=C)
    daw.answers.append("")
    bar(daw, 0).dblclick()
    assert daw.st("P", "x.markers") == []


def test_プラスボタンで小節が増える(daw):
    """末尾に 1 小節。
    決定: 未確認
    """
    daw.open(project(), only=C)
    daw.page.locator(".barctl button").first.click()
    assert daw.st("P", "x.bars") == 5


def minus(daw):
    daw.page.locator(".barctl button").nth(1).click()


def test_コードだけの末尾の小節は確認なしで消える(daw):
    """消える音がなければ、手間を増やさない(コードは ⌘Z で戻せる)。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    daw.open(project(bars=4), only=C)
    minus(daw)
    assert daw.st("P", "x.bars") == 3
    assert not daw.dialogs


def test_音がある末尾の小節は確認をキャンセルすると残る(daw):
    """気づかずに音を失わないようにする。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    daw.open(project(drum(hits=(0, 12, 13)), bars=4), only=C)
    daw.answers.append(False)
    minus(daw)
    assert daw.st("P", "x.bars") == 4
    assert "2 音が消えます" in daw.dialogs[0]


def test_音がある末尾の小節は確認でOKすると消える(daw):
    """確認したうえでなら消せる。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    daw.open(project(drum(hits=(0, 12)), bars=4), only=C)
    minus(daw)
    assert daw.st("P", "x.bars") == 3
    assert daw.hits() == [0]


def test_末尾の小節まで伸びる音があると確認を出す(daw):
    """手前の音が途中で切れるのも、音の変化。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    daw.open(project(melody(notes=((11, "c5", 2),)), bars=4), only=C)
    daw.answers.append(False)
    minus(daw)
    assert "1 音が短くなります" in daw.dialogs[0]


def test_セクション名がある末尾の小節は確認を出す(daw):
    """曲の構成の目印も失わないようにする。
    決定: ユーザー(仕様バグとして修正、2026-12-29)
    """
    daw.open(project(bars=4, markers=[{"bar": 3, "name": "サビ"}]), only=C)
    daw.answers.append(False)
    minus(daw)
    assert "サビ" in daw.dialogs[0]


def test_小節を減らすとループ範囲も曲の中に収まる(daw):
    """存在しない小節は範囲にできない。
    決定: ユーザー(欠陥として修正、2026-12-29)
    """
    daw.open(project(bars=4), only=C)
    bar(daw, 3).click(modifiers=["Shift"])
    daw.page.locator(".barctl button").nth(1).click()
    r = daw.st("loopR")
    assert r is None or r["b"] < 3
