import json

import check_melody as cm
import pytest
from daw_codegen import validate

CHORDS = [  # docs/melody.md の8小節の例(低音 A G F E)
    (0, 4, "a2 c4 e4"), (4, 4, "g2 b3 d4"), (8, 4, "f2 a3 c4"), (12, 4, "e2 g3 b3"),
    (16, 4, "a2 c4 e4"), (20, 4, "g2 c4 e4"), (24, 4, "f2 a3 d4"), (28, 2, "e2 gs3 b3"), (30, 2, "a2 c4 e4"),
]
BARS = ["c4 d4 e4 c4", "b3 c4 d4 b3", "a3 b3 c4 a3", None, "c4 d4 e4 c4", "e4 f4 g4 e4", "d4 e4 f4 d4"]


def melody():
    notes = [[bar * 4 + i, p, 1] for bar, text in enumerate(BARS) if text for i, p in enumerate(text.split())]
    return notes + [[12, "b3", 2], [28, "b3", 2], [30, "a3", 2]]


def song(notes, chords=True, **extra):
    voice = {"name": "saw"}
    tracks = [{"id": "mel", "kind": "melody", "voice": voice, "notes": notes}]
    if chords:
        tracks.append({"id": "pad", "kind": "chord", "voice": voice,
                       "notes": [[b, p, ln] for b, ln, text in CHORDS for p in text.split()]})
    return validate({"name": "t", "bars": 8, "key": {"root": "a", "scale": "minor"}, "tracks": tracks, **extra})


def warns(notes, **kw):
    return cm.check(song(notes, **kw))[1]


def test_documented_example_has_no_warnings():
    report, w = cm.check(song(melody()), voice="chisei")
    assert w == []
    assert "a3〜g4" in report[2]


def test_wide_leaps_are_reported():
    w = warns([[0, "c4", 1], [1, "c5", 1], [2, "a3", 1], [3, "a4", 1]], chords=False)
    assert any("2度以内" in x for x in w)
    assert any("跳躍が" in x for x in w)
    assert any("戻っていない" in x for x in w)
    assert any("音域" in x for x in w)


def test_vocal_range():
    w = cm.check(song([[0, "e3", 1], [1, "f3", 1]], chords=False), voice="chisei")[1]
    assert any("推奨音域" in x for x in w)


def test_no_breath_over_four_bars():
    w = warns([[i, ["c4", "d4"][i % 2], 1] for i in range(20)], chords=False)
    assert any("休みなし" in x for x in w)


def test_leap_in_sixteenths():
    w = warns([[0, "c4", 0.25], [0.25, "e4", 0.25], [0.5, "d4", 1]], chords=False)
    assert any("16分" in x for x in w)


def test_strong_beat_non_chord_tone_needs_stepwise_resolution():
    prog = [["a", "minor"]] * 8
    held = warns([[0, "d4", 2], [2, "e4", 1]], chords=False, prog=prog)
    assert not any("和音の外" in x for x in held)     # d → e(和音の音)へ2度で解決
    left = warns([[0, "d4", 1], [1, "a3", 1]], chords=False, prog=prog)
    assert any("和音の外" in x for x in left)


def test_same_shape_four_times():
    notes = [[bar * 4 + i, p, 1] for bar in range(4) for i, p in enumerate(["c4", "d4", "e4"])]
    assert any("同じ形" in x for x in warns(notes, chords=False))


def test_track_must_be_specified_when_ambiguous():
    project = song(melody())
    project["tracks"].append({**project["tracks"][0], "id": "other"})
    with pytest.raises(ValueError, match="--track"):
        cm.check(project)
    assert cm.check(project, "other")[0][0].startswith("other")


def test_main_exit_codes(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(cm, "WORK", tmp_path)
    (tmp_path / "daw").mkdir()
    (tmp_path / "daw" / "t.json").write_text(json.dumps(song(melody())), encoding="utf-8")
    assert cm.main(["t"]) == 0
    assert cm.main(["missing"]) == 2
    assert "OK" in capsys.readouterr().out
