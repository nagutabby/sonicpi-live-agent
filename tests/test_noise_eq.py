import json
import wave

import daw_codegen as g
import noise_eq as ne
import numpy as np
import pytest


@pytest.fixture(autouse=True)
def noise_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(ne, "DIR", tmp_path)
    return tmp_path


def power(y, lo, hi):
    """周波数 lo〜hi Hz の平均の強さ。"""
    spec = np.abs(np.fft.rfft(y)) ** 2
    f = np.fft.rfftfreq(len(y), 1 / ne.SR)
    return float(spec[(f >= lo) & (f < hi)].mean())


def tone(**voice):
    return ne.normalize(voice, False)


def project(kind, voice, **track):
    key = {"drum": "hits"}.get(kind, "notes")
    default = [[0, 60]] if kind == "drum" else [[0, "a4", 1, 60]]
    return {"name": "p", "bpm": 120, "bars": 1, "tracks": [
        {"id": "n", "kind": kind, "voice": {"name": "noise_eq", **voice}, key: default, **track}]}


def test_bandpass_makes_the_note_stand_out():
    y = ne.synthesize(tone(bands=[{"freq": 1, "q": 50, "gain": 0}]), 69, 1.0)   # A4 = 440Hz
    assert power(y, 435, 445) > 100 * power(y, 1000, 2000)
    assert np.max(np.abs(y)) <= 0.95 + 1e-9


def test_band_frequency_follows_the_note_and_the_multiple():
    p = tone(bands=[{"freq": 2, "q": 50, "gain": 0}])
    y = ne.synthesize(p, 57, 1.0)   # A3 = 220Hz の 2 倍
    assert power(y, 435, 445) > 100 * power(y, 215, 225)


def test_serial_eq_cuts_the_low_end_of_a_drum():
    y = ne.synthesize(ne.normalize({"eq": [{"type": "highpass", "freq": 8000, "q": 0.7}], "decay": 0.5}, True), None, 0)
    assert power(y, 10000, 14000) > 100 * power(y, 100, 1000)
    assert len(y) == ne.SR // 2 and abs(y[-200:]).max() < 0.01   # decay の長さで消える


def test_peak_and_notch_and_shelf_shape_the_noise():
    def made(kind, gain=0.0, q=2.0):
        return ne.synthesize(ne.normalize({"bands": [], "eq": [{"type": kind, "freq": 1000, "q": q, "gain": gain}], "decay": 1}, True), None, 0)

    assert power(made("peak", 18), 950, 1050) > 10 * power(made("peak", 18), 8000, 9000)
    assert power(made("notch"), 990, 1010) < 0.1 * power(made("notch"), 8000, 9000)
    assert power(made("lowshelf", -30), 50, 200) < 0.05 * power(made("lowshelf", -30), 8000, 9000)
    assert power(made("highshelf", -30), 8000, 9000) < 0.05 * power(made("highshelf", -30), 50, 200)


def test_same_settings_make_the_same_sound():
    a, b = ne.synthesize(tone(), 60, 0.5), ne.synthesize(tone(), 60, 0.5)
    assert np.array_equal(a, b)


def test_render_writes_a_mono_wav_once(noise_dir):
    path = ne.render(tone(), 60, 1)
    with wave.open(path) as w:
        assert (w.getnchannels(), w.getframerate(), w.getnframes()) == (1, 48000, 48000)
    before = (noise_dir / path).stat().st_mtime_ns
    assert ne.render(tone(), 60, 1) == path and (noise_dir / path).stat().st_mtime_ns == before
    assert ne.render(tone(bands=[{"freq": 1, "q": 5, "gain": 0}]), 60, 1) != path   # 中身が違えば別のファイル


def test_everything_filtered_out_is_silence_not_amplified_noise():
    silent = {"bands": [{"freq": 32, "q": 10, "gain": 0}], "eq": []}   # 最高音の 32 倍は再生できないので、帯域が残らない
    assert not ne.synthesize(tone(**silent), 127, 0.1).any()


def test_missing_settings_get_defaults_and_values_are_clamped():
    v = g.validate(project("melody", {}))["tracks"][0]["voice"]
    assert v["bands"] == ne.DEFAULTS["tone"]["bands"] and v["cutoff"] == 130
    v = g.validate(project("melody", {"bands": [{"freq": 999, "q": 9999, "gain": -999}]}))["tracks"][0]["voice"]
    assert v["bands"] == [{"freq": 32, "q": 200, "gain": -36}]
    v = g.validate(project("drum", {"bands": [], "eq": [], "decay": 99}))["tracks"][0]["voice"]
    assert (v["bands"], v["eq"], v["decay"]) == ([], [], 4)
    assert len(g.validate(project("melody", {"bands": [{}] * 20}))["tracks"][0]["voice"]["bands"]) == ne.MAX_BANDS


def test_unknown_filter_type_is_an_error():
    with pytest.raises(ValueError, match="EQ の種類"):
        g.validate(project("melody", {"eq": [{"type": "bandstop", "freq": 100}]}))


def test_code_plays_a_noise_wav_per_pitch(noise_dir):
    code = g.generate(project("chord", {}, notes=[[0, "a4", 1, 60], [0, "c5", 2, 60], [2, "a4", 1, 60]]))
    assert "noise_n = {69 => " in code and ", 72 => " in code and len(list(noise_dir.glob("*.wav"))) == 2
    assert "sample noise_n[note(n)], amp: 1 * vel / 60.0" in code and "sustain: l" in code
    assert "load_sample" in code and "use_synth" not in code


def test_wav_is_long_enough_for_the_longest_note(noise_dir):
    code = g.generate(project("melody", {"release": 1}, notes=[[0, "a4", 4, 60], [0, "a4", 1, 60]]))
    path = code.split('noise_n = {69 => ')[1].split('"')[1]
    with wave.open(path) as w:
        assert w.getnframes() / w.getframerate() >= (4 + 1) * 60 / 120


def test_glide_changes_the_playback_rate():
    code = g.generate(project("melody", {"glide": 0.25}, notes=[[0, "a4", 1, 60], [1, "bb4", 1, 60]]))
    assert "rate_slide: g" in code and "control s, rate: 2**(bd / 12.0)" in code
    assert "[0, :a4, 1, 60, 1, 0.75, 0.25]" in code


def test_drum_code_plays_the_noise_wav(noise_dir):
    code = g.generate(project("drum", {}))
    path = str(next(noise_dir.glob("*.wav")))
    assert f"sample {json.dumps(path)}, amp:" in code and f"load_sample {json.dumps(path)}" in code


def test_stems_of_noise_sounds_are_valid():
    noise = [s for s in g.list_stems() if s["voice"]["name"] == "noise_eq"]
    assert {s["kind"] for s in noise} == {"drum", "chord", "melody"}


def test_recorded_wav_instruments_are_gone(tmp_path):
    for kind in ("drum", "melody"):
        with pytest.raises(ValueError, match="音色が見つかりません"):
            g.validate({"tracks": [{"id": "v", "kind": kind, "voice": {"name": "work/samples/violin_section"}}]})
    assert all("work/samples" not in s["voice"]["name"] for s in g.list_stems())
