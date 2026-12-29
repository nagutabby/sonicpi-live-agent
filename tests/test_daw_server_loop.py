"""再生中の繰り返しの入り切り: サーバー側の停止の予約。音は鳴らさない。"""

import time

import daw_server
import pytest


@pytest.fixture
def player():
    p = daw_server.Player()
    p.first, p.seconds, p.started = 4.0, 4.0, time.monotonic() - 9.0   # 4 秒の曲を鳴らし始めて 9 秒(3 周目の 1 秒目)
    yield p
    if p.stopper:
        p.stopper.cancel()


def test_繰り返しを切ると今の周の終わりに停止を予約する(player):
    player.set_loop(False)
    assert player.stopper.interval == pytest.approx(3.0 + 2.5, abs=0.2)   # 残り 3 秒 + 余韻


def test_繰り返しを入れると停止の予約を取り消す(player):
    player.set_loop(False)
    player.set_loop(True)
    assert player.stopper is None


def test_再生していなければ何も予約しない():
    p = daw_server.Player()
    p.set_loop(False)
    assert p.stopper is None
