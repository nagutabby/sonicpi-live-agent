"""画面のファイルを配る範囲(ビルド結果 web/dist/ の .html・.js・.css だけ)。"""

import os

import daw_server
import pytest


@pytest.fixture
def web(tmp_path, monkeypatch):
    """ビルド済みの web/ に見立てたフォルダ(実際のビルド結果には依存しない)。"""
    for name, body in (("src/app.svelte", "x"), ("dist/index.html", "x"), ("dist/_astro/app.js", "x"), ("dist/_astro/app.css", "x"),
                       ("dist/_astro/secret.txt", "x"), ("secret.js", "x")):
        f = tmp_path / name
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(body)
        os.utime(f, (1000, 1000))
    monkeypatch.setattr(daw_server, "WEB", tmp_path)
    monkeypatch.setattr(daw_server, "STATIC", tmp_path / "dist")
    return tmp_path


def test_ビルドした画面は配る(web):
    assert daw_server.static_file("index.html")
    assert daw_server.static_file("_astro/app.js")


def test_ビルド結果の外のファイルは配らない(web):
    assert daw_server.static_file("../secret.js") is None
    assert daw_server.static_file("../../AGENTS.md") is None
    assert daw_server.static_file("/etc/hosts") is None
    assert daw_server.static_file("_astro/secret.txt") is None


def test_ビルドし直すと画面がリロードされる(web):
    """ホットリロードの対象にビルド結果が含まれる。"""
    before = daw_server.version()
    os.utime(web / "dist/_astro/app.js", (2000, 2000))
    assert daw_server.version() != before


def test_ソースがビルドより新しいと知らせる(web):
    assert daw_server.stale_build() is None
    os.utime(web / "src/app.svelte", (2000, 2000))
    assert "pnpm" in daw_server.stale_build()


def test_未ビルドならビルドの手順を知らせる(web):
    (web / "dist/index.html").unlink()
    assert daw_server.stale_build() == daw_server.BUILD_HINT
