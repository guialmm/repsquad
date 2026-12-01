from datetime import UTC, datetime, timedelta

from app.auth.rate_limit import window_failures


def test_window_expires_at_exactly_fifteen_minutes():
    start = datetime(2026, 11, 30, 12, tzinfo=UTC)
    expires = start + timedelta(minutes=15)

    assert window_failures(5, expires, expires - timedelta(microseconds=1)) == 5
    assert window_failures(5, expires, expires) == 0
