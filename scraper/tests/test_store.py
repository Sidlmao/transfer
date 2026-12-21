import psycopg
import pytest

from neu_scraper import db


class FakeConn:
    def __init__(self):
        self.closed = False

    def close(self):
        self.closed = True


def test_store_reconnects_and_retries(monkeypatch):
    made = []
    monkeypatch.setattr(db, "connect", lambda url: made.append(FakeConn()) or made[-1])
    monkeypatch.setattr(db.time, "sleep", lambda s: None)
    store = db.Store("postgresql://x", max_attempts=3)
    calls = []

    def flaky(conn, value):
        calls.append(conn)
        if len(calls) < 3:
            raise psycopg.OperationalError("server closed the connection unexpectedly")
        return value * 2

    assert store.call(flaky, 21) == 42
    assert len(made) == 3  # initial + two reconnects
    assert made[0].closed and made[1].closed and not made[2].closed
    assert calls == made  # each attempt used the then-current connection


def test_store_gives_up(monkeypatch):
    monkeypatch.setattr(db, "connect", lambda url: FakeConn())
    monkeypatch.setattr(db.time, "sleep", lambda s: None)
    store = db.Store("postgresql://x", max_attempts=2)

    def dead(conn):
        raise psycopg.OperationalError("the connection is closed")

    with pytest.raises(db.DatabaseUnavailable):
        store.call(dead)
