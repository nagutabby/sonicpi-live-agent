import auto_mix as am
import pytest


def track(i, kind, name, events=(), **extra):
    key = "hits" if kind == "drum" else "notes"
    return {"id": i, "kind": kind, "voice": {"name": name, "amp": 1}, key: list(events), **extra}


def test_roles_from_kind_and_voice():
    ts = [
        track("kick", "drum", "bd_haus"), track("sn", "drum", "sn_dolf"), track("h", "drum", "hat_cab"),
        track("c", "drum", "drum_cymbal_hard"), track("rc", "drum", "work/samples/reverse/rev_snare.wav"),
        track("sub", "bass", "sine"), track("b", "bass", "dsaw"), track("n", "melody", "noise", [[0, "a4", 1, 60]] * 9),
        track("a", "melody", "pluck", [[0, "a4", 1, 60]] * 3), track("bell", "melody", "pretty_bell", [[0, "a4", 1, 60]]),
        track("pad", "chord", "prophet", [[0, "a3", 4, 60]]), track("arp", "chord", "pluck", [[0, "a3", 0.25, 60]]),
    ]
    assert am.assign_roles(ts) == {
        "kick": "kick", "sn": "snare", "h": "hat", "c": "cymbal", "rc": "fx", "sub": "sub", "b": "bass",
        "n": "fx", "a": "lead", "bell": "melody", "pad": "pad", "arp": "arp",
    }


def test_busiest_window_prefers_most_notes_then_earliest():
    t = track("a", "melody", "saw", [[0, "a4", 1, 60], [16, "a4", 1, 60], [17, "a4", 1, 60]])
    assert am.busiest_window(t, bars=8, slot=2, meter=4) == 3  # 4〜5 小節目に 2 音


def test_probe_plays_one_track_at_a_time_with_kick_first_and_no_fx():
    proj = {"name": "s", "bpm": 120, "bars": 4, "meter": 4, "tracks": [
        track("a", "melody", "saw", [[8, "a4", 1, 60]]), track("kick", "drum", "bd_haus", [[0, 90]]),
        track("m", "melody", "saw", [[0, "a4", 1, 60]], mute=True), {"id": "rv", "kind": "fx", "voice": {"name": "reverb"}},
    ]}
    probe, slots = am.build_probe(proj, 2)
    assert [t["id"] for t in probe["tracks"]] == ["kick", "a"] and probe["bars"] == 6
    assert probe["tracks"][1]["notes"] == [[16, "a4", 1, 60]]  # 1〜2 小節の区間(8 拍目は 2 本目の区間の外)でなく、3 小節目を含む区間
    assert slots[1]["start"] == 12


def test_probe_too_long_is_rejected():
    proj = {"name": "s", "bpm": 120, "bars": 4, "tracks": [track(f"k{i}", "drum", "bd_haus", [[0, 90]]) for i in range(30)]}
    with pytest.raises(ValueError):
        am.build_probe(proj, 4)


def test_propose_matches_targets_relative_to_kick():
    measured = {"kick": {"lufs": -20.0}, "pad": {"lufs": -20.0}, "quiet": {"lufs": -70.0}}
    plan, trim = am.propose(measured, {"kick": 1, "pad": 1, "quiet": 1}, {"kick": "kick", "pad": "pad", "quiet": "fx"})
    assert plan["kick"]["amp"] == 1 and plan["pad"]["amp"] == round(10 ** (-13 / 20), 3)
    assert "quiet" not in plan and trim == 0


def test_propose_lowers_everything_when_amp_would_exceed_the_limit():
    measured = {"kick": {"lufs": -20.0}, "a": {"lufs": -50.0}}
    plan, trim = am.propose(measured, {"kick": 1, "a": 16}, {"kick": "kick", "a": "lead"})
    assert plan["a"]["amp"] == 32 and trim > 0 and plan["kick"]["amp"] < 1


def test_propose_needs_a_kick():
    with pytest.raises(ValueError):
        am.propose({"a": {"lufs": -20.0}}, {"a": 1}, {"a": "lead"})


def test_only_keeps_the_kick_and_the_named_tracks():
    proj = {"name": "s", "bpm": 120, "bars": 4, "tracks": [
        track("a", "melody", "saw", [[0, "a4", 1, 60]]), track("b", "melody", "saw", [[0, "a4", 1, 60]]),
        track("kick", "drum", "bd_haus", [[0, 90]]),
    ]}
    assert [t["id"] for t in am.only_tracks(proj, ["b"])["tracks"]] == ["kick", "b"]
    with pytest.raises(ValueError):
        am.only_tracks(proj, ["zz"])
