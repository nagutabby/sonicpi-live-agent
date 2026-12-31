import lyric_check as lc

BAR = [["あ", "C4", 1], ["い", "D4", 1], ["う", "E4", 1], ["え", "F4", 1]]


def spec(notes, bpm=120):
    return {"bpm": bpm, "notes": notes}


def test_clean_phrase_has_no_findings():
    errors, warns, _ = lc.check(spec(BAR))
    assert errors == [] and warns == []


def test_two_moras_in_one_note_is_error_but_youon_is_ok():
    errors, _, _ = lc.check(spec([["きょ", "C4", 1], ["おお", "D4", 1], ["う", "E4", 2]]))
    assert len(errors) == 1 and "おお" in errors[0]


def test_devoicing_needs_full_width_mark_and_a_second_mora():
    assert lc.check(spec([["です’", "C4", 4]]))[:2] == ([], [])
    assert any("脱落しない" in w for w in lc.check(spec([["す’", "C4", 4]]))[1])
    assert any("全角" in e for e in lc.check(spec([["す'", "C4", 4]]))[0])


def test_particle_range_and_tempo_warnings():
    _, warns, _ = lc.check(spec([["は", "C6", 4]], bpm=170))
    assert any("わ" in w for w in warns) and any("音域" in w for w in warns) and any("テンポ" in w for w in warns)


def test_short_rest_inside_phrase_warns():
    _, warns, _ = lc.check(spec([["あ", "C4", 1.5], ["", "", 0.5], ["い", "D4", 1], ["う", "E4", 1]]))
    assert any("休符" in w for w in warns)


def test_long_phrase_without_breath_warns():
    notes = BAR * 5
    assert any("息継ぎ" in w for w in lc.check(spec(notes))[1])
    notes[7] = {"lyric": "え", "pitch": "F4", "beats": 1, "breath": True}
    assert not any("息継ぎ" in w for w in lc.check(spec(notes))[1])


def test_bad_expression_is_an_error_and_late_vibrato_warns():
    assert any("glide" in e for e in lc.check(spec([{"lyric": "あ", "pitch": "C4", "beats": 4, "glide": True}]))[0])
    note = {"lyric": "あ", "pitch": "C4", "beats": 0.5, "vib": True}
    assert any("かからない" in w for w in lc.check(spec([note, ["", "", 3.5]]))[1])


def en(notes, bpm=120):
    return {"voice": "chis-a", "bpm": bpm, "notes": notes}


def test_english_syllables_and_voice_range():
    errors, warns, infos = lc.check(en([["li", "F3", 1], ["-ke", "G3", 1], ["don't", "A3", 2]], bpm=75))
    assert errors == [] and warns == [] and infos == []   # F3 と 75 BPM は Chis-A なら推奨の中
    assert any("2 音節" in i for i in lc.check(en([["hello", "C4", 4]]))[2])
    assert syllable_counts(["like", "love", "little", "fire", "open"]) == [1, 1, 2, 1, 2]


def syllable_counts(words):
    return [lc.syllables(w) for w in words]


def test_english_errors():
    assert any("英字" in e for e in lc.check(en([["あ", "C4", 4]]))[0])
    assert any("2 語" in e for e in lc.check(en([["I am", "C4", 4]]))[0])
    assert any("直前" in e for e in lc.check(en([["-ke", "C4", 4]]))[0])
    assert any("voice" in e for e in lc.check({"voice": "x", "bpm": 120, "notes": BAR})[0])
