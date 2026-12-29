"""画面のファイルを配る範囲(daw_static/ の .js と .css だけ)。"""

import daw_server


def test_部品のJavaScriptは配る():
    assert daw_server.static_file("components/ruler.js")


def test_daw_staticの外のファイルは配らない():
    assert daw_server.static_file("../daw_server.py") is None
    assert daw_server.static_file("../../AGENTS.md") is None
    assert daw_server.static_file("/etc/hosts") is None


def test_部品のファイルを直すと画面がリロードされる():
    """ホットリロードの対象に部品が含まれる。"""
    assert daw_server.STATIC / "components" / "ruler.js" in daw_server.static_files()
