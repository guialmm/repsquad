from datetime import UTC, datetime, timedelta
from hashlib import sha256
from math import ceil

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import LoginAttempt

WINDOW = timedelta(minutes=15)
EMAIL_LIMIT = 5
IP_LIMIT = 30


def login_now() -> datetime:
    return datetime.now(UTC)


def window_failures(failures: int, expires_at: datetime, now: datetime) -> int:
    return failures if now < expires_at else 0


def _lock_counter(session: Session, scope: str, value: str) -> LoginAttempt:
    key = f"{scope}:{sha256(value.encode()).hexdigest()}"
    session.execute(
        insert(LoginAttempt)
        .values(key=key, failures=0, expires_at=login_now())
        .on_conflict_do_nothing(index_elements=[LoginAttempt.key])
    )
    return session.scalars(
        select(LoginAttempt)
        .where(LoginAttempt.key == key)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).one()


def lock_counters(
    session: Session, ip: str, email: str, *, scope: str = ""
) -> tuple[LoginAttempt, LoginAttempt]:
    # Todos os logins travam primeiro o IP e depois o e-mail, inclusive em instâncias diferentes.
    return _lock_counter(session, "ip", f"{scope}{ip}"), _lock_counter(
        session, "email", f"{scope}{email}"
    )


def retry_after(ip: LoginAttempt, email: LoginAttempt, now: datetime) -> int:
    return max(
        (
            ceil((counter.expires_at - now).total_seconds())
            for counter, limit in ((ip, IP_LIMIT), (email, EMAIL_LIMIT))
            if window_failures(counter.failures, counter.expires_at, now) >= limit
        ),
        default=0,
    )


def record_failure(counter: LoginAttempt, now: datetime) -> None:
    failures = window_failures(counter.failures, counter.expires_at, now)
    if failures == 0:
        counter.expires_at = now + WINDOW
    counter.failures = failures + 1


def reset_email(counter: LoginAttempt, now: datetime) -> None:
    counter.failures = 0
    counter.expires_at = now
