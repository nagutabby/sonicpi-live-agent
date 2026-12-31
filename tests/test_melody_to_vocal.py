import json

import chisa
import melody_to_vocal as mv
import pytest
from daw_codegen import validate


def song(notes, **extra):
    track = {"id": "mel", "kind": "melody", "voice": {"name": "saw"}, "notes": notes}
    return validate({"name": "t", "bpm": 110, "bars": 4, "tracks": [track], **extra})


def test_keeps_pitches_and_onsets_and_pads_to_bar():
    spec, bars, _, filled = mv.convert(song([[1, "c4", 1], [2, "fs4", 1], [4, "eb4", 2]]), None, ["ら"], "chisei", None)
    assert bars == (1, 2) and filled == 0
    assert spec["notes"] == [["", "", 1.0], ["ら", "C4", 1.0], ["ら", "F#4", 1.0], ["", "", 1.0],
                             ["ら", "Eb4", 2.0], ["", "", 2.0]]
    bpm, notes, _ = chisa.load_phrase(spec)     # VoiSona 用の変換が読める形
    assert bpm == 110 and sum(n.beats for n in notes) == 8


def test_short_gaps_are_filled_and_syllables_cycle():
    spec, _, _, filled = mv.convert(song([[0, "c4", 0.75], [1, "d4", 1], [2, "e4", 2]]), None, ["た", "ら"], "chisei", None)
    assert filled == 1
    assert spec["notes"] == [["た", "C4", 1.0], ["ら", "D4", 1.0], ["た", "E4", 2.0]]


def test_bar_range():
    project = song([[0, "c4", 1], [4, "d4", 1], [8, "e4", 1]])
    spec, bars, used, _ = mv.convert(project, None, ["la"], "chis-a", "2-2")
    assert bars == (2, 2) and spec["voice"] == "chis-a"
    assert spec["notes"] == [["la", "D4", 1.0], ["", "", 3.0]]
    assert "2小節目の1拍目から 1音" in mv.report(used, bars[0])[0]
    with pytest.raises(ValueError, match="--bars"):
        mv.convert(project, None, ["la"], "chis-a", "3-9")


def test_only_four_four():
    with pytest.raises(ValueError, match="4/4"):
        mv.convert(song([[0, "c4", 1]], meter=3), None, ["ら"], "chisei", None)


def test_main_never_overwrites(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(mv, "WORK", tmp_path)
    (tmp_path / "daw").mkdir()
    (tmp_path / "daw" / "t.json").write_text(json.dumps(song([[0, "c4", 4]])), encoding="utf-8")
    assert mv.main(["t"]) == 0
    assert mv.main(["t", "--syllable", "た"]) == 0
    files = sorted(f.name for f in (tmp_path / "vocals").iterdir())
    assert files == ["01_t_syl.json", "02_t_syl.json"]
    assert json.loads((tmp_path / "vocals" / files[1]).read_text(encoding="utf-8"))["notes"] == [["た", "C4", 4.0]]
    assert mv.main(["missing"]) == 2
    assert "小節ごとの音の数: 1:1" in capsys.readouterr().out
