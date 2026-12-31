import math
import shutil
import wave

import chisa
import numpy as np
import pytest
import tssln

N = tssln.Node


def template(language="ja_JP") -> bytes:
    """VoiSona で保存した空のプロジェクトと同じ骨組み。"""
    state = N("StateInformation", {"VersionOfAppFileSaved": "1.10.1.0"}, [
        N("VoiceInformation", {"CharacterName": "Chis-A", "Language": language, "VoiceVersion": "2.0.0"}),
        N("GlobalParameters", {"GlobalTune": 0.0, "GlobalVibAmp": 1.0, "GlobalAlpha": 0.0}),
        N("Song", children=[N("Score", children=[N("Key", {"Clock": 0, "Fifths": 2, "Mode": 0})])]),
        N("Parameter", {"VocoderLogF0": 0.0}, [N("Timing", {"Length": 1})]),
        N("SignerConfig"),
    ])
    track = N("Track", {"Type": 0, "Name": "Singer1", "PluginData": tssln.dumps(state)})
    audio = N("Track", {"Type": 2, "Name": "Audio1"})
    return tssln.dumps(N("TSSolution", {"VersionOfAppFileSaved": "1.10.1.0"}, [N("Tracks", children=[track, audio])]))


def phrase(*notes, **extra):
    return {"bpm": 120, "notes": list(notes), **extra}


def note(lyric="あ", pitch="A4", beats=2, **opts):
    return {"lyric": lyric, "pitch": pitch, "beats": beats, **opts}


def test_value_tree_bytes_and_round_trip():
    node = N("A", {"i": 0, "b": True, "f": 1.5, "s": "か", "x": b"\x00\x01", "r": tssln.Raw(b"\x09")}, [N("B")])
    data = tssln.dumps(node)
    assert data.startswith(b"A\0\x01\x06i\0\x01\x05\x01\x00\x00\x00\x00b\0\x01\x01\x02")
    assert tssln.loads(data) == node
    assert tssln.dumps(N("E")) == b"E\0\0\0"   # 0 は 1 バイト
    with pytest.raises(ValueError):
        tssln.loads(data[:-1])


def test_build_writes_notes_after_one_empty_bar_and_keeps_voice():
    bpm, notes, g = chisa.load_phrase(phrase(note("き", "C4", 1, breath=True), ["", "", 1], note("み", "Bb4", 2),
                                             **{"global": {"alpha": 0.2}}))
    data, warns = chisa.build_tssln(template(), bpm, notes, g, "t_v1")
    assert warns == []
    assert [t.attrs["Name"] for t in tssln.loads(data).child("Tracks").children] == ["t_v1", "Audio1"]
    _, state = chisa.singing_state(tssln.loads(data))
    assert state.child("VoiceInformation").attrs["CharacterName"] == "Chis-A"
    assert state.child("GlobalParameters").attrs["GlobalAlpha"] == 0.2
    score = state.child("Song").child("Score")
    assert score.child("Key").attrs["Fifths"] == 2
    first, second = score.all("Note")
    assert (first.attrs["Clock"], first.attrs["Duration"], first.attrs["Breath"]) == (3840, 960, True)
    assert (second.attrs["Clock"], second.attrs["PitchStep"], second.attrs["PitchOctave"]) == (5760, 10, 4)
    assert state.child("Parameter").children == []   # 指定のない曲線は AI の自動に任せる


def test_scoop_and_vibrato_curves():
    bpm, notes, _ = chisa.load_phrase(phrase(note(scoop=True, vib={"amp": 30, "delay": 250, "fade": 250}), note()))
    c = chisa.curves(bpm, notes)
    start = 400  # 4 拍 @120 = 2 秒 = 400 目盛り
    cents = {k: 1200 * math.log2(math.exp(v) / 440) for k, v in c["LogF0"].items()}
    assert min(cents) == start and cents[start] == pytest.approx(-80) and cents[max(cents)] == pytest.approx(0)
    assert max(cents) == start + 23   # 120ms
    assert c["VibAmp"][start + 49] == 0 and c["VibAmp"][start + 75] == pytest.approx(15) and c["VibAmp"][start + 199] == 30
    assert c["VibFrq"][start] == 5.5 and start + 200 not in c["VibAmp"]


def test_overshoot_passes_the_target_by_the_model_amount():
    bpm, notes, _ = chisa.load_phrase(phrase(note(pitch="C4"), note(pitch="G4", overshoot=True)))
    off = chisa.pitch_offsets(notes, 1, 200)
    assert off[0] == pytest.approx(-700)
    assert max(off.values()) == pytest.approx(0.132 * 700, rel=0.02)
    assert max(off, key=off.get) == pytest.approx(107 / 5, abs=1)


def test_fall_and_prep_shape_the_end_of_the_note():
    bpm, notes, _ = chisa.load_phrase(phrase(note(pitch="C4", prep=True), note(pitch="G4", fall={"cents": 200})))
    prep = chisa.pitch_offsets(notes, 0, 200)
    assert min(prep.values()) == pytest.approx(-0.06 * 700, rel=0.01)   # 上がる前に下へ
    assert chisa.pitch_offsets(notes, 1, 200)[199] == pytest.approx(-200)


@pytest.mark.parametrize("bad", [
    phrase(note(vib={"depth": 1}), note()),
    phrase(note(glide=True), note()),
    phrase(note(), ["", "", 1]),
    phrase(note(beats=2.1), note(beats=1.9)),
])
def test_invalid_phrases_are_rejected(bad):
    with pytest.raises(ValueError):
        bpm, notes, _ = chisa.load_phrase(bad)
        chisa.curves(bpm, notes)


def test_curve_node_run_length_and_back():
    values = {10: 1.0, 11: 1.0, 12: 2.0, 20: 2.0}
    node = chisa.curve_node("VibAmp", values)
    assert [d.attrs.get("Repeat", 1) for d in node.children] == [2, 1, 1] and node.attrs["Length"] == 521
    assert chisa.expand_curve(node) == values


def test_inspect_reads_back_expressions():
    bpm, notes, g = chisa.load_phrase(phrase(note(scoop=True, vib=True), note("い", "B4")))
    report = "\n".join(chisa.inspect_report(chisa.build_tssln(template(), bpm, notes, g, "t")[0]))
    assert "A4" in report and "-80" in report and "5.5Hz" in report and "B4" in report


def test_musicxml_ties_across_bars():
    bpm, notes, _ = chisa.load_phrase(phrase(note(beats=3), note("い", beats=2, breath=True), ["", "", 3]))
    xml = chisa.build_musicxml(bpm, notes, "t")
    assert xml.count("<tie type=") == 2 and xml.count("<lyric>") == 2 and xml.count("<breath-mark/>") == 1
    assert xml.count("<measure ") == 3   # 頭の休みの 1 小節 + 2 小節


@pytest.mark.parametrize("lead", [4.0, 0.0])
def test_clip_detects_lead_keeps_length_and_applies_gain(lead):
    sr, bpm = 8000, 120
    _, notes, _ = chisa.load_phrase(phrase(note(gain_db=-6), note("い")))
    x = np.concatenate([np.zeros(int(lead * sr / 2)), np.full(2 * sr, 0.5)])
    assert chisa.detect_lead(x, sr, bpm, 0.0)[0] == lead
    y = chisa.clip_audio(x, sr, bpm, notes, lead)
    assert len(y) == 2 * sr and y[-1] == 0
    assert y[sr // 2] == pytest.approx(0.5 * 10 ** (-6 / 20)) and y[int(1.5 * sr)] == pytest.approx(0.5)


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg がない")
def test_clip_command_reads_the_build_record(tmp_path, monkeypatch, capsys):
    import json
    src = tmp_path / "x_v1.wav"
    (tmp_path / "x_v1.build.json").write_text(json.dumps(phrase(note(beats=4))), encoding="utf-8")
    with wave.open(str(src), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(48000)
        w.writeframes(np.concatenate([np.zeros(96000), np.full(96000, 8000)]).astype("<i2").tobytes())
    monkeypatch.setattr("sys.argv", ["chisa.py", "clip", str(src)])
    assert chisa.main() == 0
    with wave.open(str(tmp_path / "x_v1_clip.wav"), "rb") as w:
        assert w.getnframes() == 96000
    assert "頭 4 拍" in capsys.readouterr().out


def test_template_must_match_the_voice():
    bpm, notes, g = chisa.load_phrase(phrase(note("li", "C4", 2), note("-ke", "D4", 2), voice="chis-a"))
    assert chisa.build_tssln(template("en_US"), bpm, notes, g, "t", "chis-a")[1] == []
    assert "Chis-A" in chisa.build_tssln(template("ja_JP"), bpm, notes, g, "t", "chis-a")[1][0]
    assert "知声" in chisa.build_tssln(template("en_US"), bpm, notes, g, "t")[1][0]


def test_english_syllables_join_into_words():
    _, notes, _ = chisa.load_phrase(phrase(note("li", "C4", 1), note("-ke", "D4", 1), note("you", "E4", 2), voice="chis-a"))
    assert chisa.words(notes) == [("like", 0.0, 2.0), ("you", 2.0, 2.0)]
