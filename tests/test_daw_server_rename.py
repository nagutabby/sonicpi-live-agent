"""曲の改名(work/daw/ の .json と .rb)。"""

import json

import daw_server
import pytest

SONG = {"name": "song", "bpm": 120, "bars": 1, "tracks": []}


@pytest.fixture
def projects(tmp_path, monkeypatch):
    monkeypatch.setattr(daw_server, "PROJECTS", tmp_path)
    for name in ("song", "keep"):
        (tmp_path / f"{name}.json").write_text(json.dumps({**SONG, "name": name}), encoding="utf-8")
        (tmp_path / f"{name}.rb").write_text(f"# {name}\n", encoding="utf-8")
    return tmp_path


def names(d):
    return sorted(f.name for f in d.iterdir())


def test_改名するとjsonとrbの名前が変わる(projects):
    daw_server.rename_project("song", "renamed")
    assert names(projects) == ["keep.json", "keep.rb", "renamed.json", "renamed.rb"]
    assert json.loads((projects / "renamed.json").read_text(encoding="utf-8"))["name"] == "renamed"


@pytest.mark.parametrize("taken", ["keep", "Keep"])
def test_既にある名前への改名は断る(projects, taken):
    """macOS は大文字と小文字を区別しないので、違いがそれだけの名前も同じとみなす。"""
    with pytest.raises(FileExistsError):
        daw_server.rename_project("song", taken)
    assert names(projects) == ["keep.json", "keep.rb", "song.json", "song.rb"]


def test_大文字小文字だけの改名はできる(projects):
    daw_server.rename_project("song", "Song")
    assert names(projects) == ["Song.json", "Song.rb", "keep.json", "keep.rb"]


@pytest.mark.parametrize("bad", ["../x", "", "a/b"])
def test_使えない名前への改名は断る(projects, bad):
    with pytest.raises(ValueError):
        daw_server.rename_project("song", bad)
    assert "song.json" in names(projects)
