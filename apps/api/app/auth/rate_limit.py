from datetime import UTC, datetime, timedelta
from hashlib import sha256
from math import ceil

from sqlalchemy import and_, case, delete, func, or_, select, update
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


def _key(scope: str, value: str) -> str:
    return f"{scope}:{sha256(value.encode()).hexdigest()}"


def clear_account_email(session: Session, email: str) -> None:
    keys = [_key("email", f"{scope}{email}") for scope in ("", "forgot:", "reset:", "delete:")]
    session.execute(delete(LoginAttempt).where(LoginAttempt.key.in_(keys)))


def _lock_counter(session: Session, scope: str, value: str) -> LoginAttempt:
    key = _key(scope, value)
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


def lock_account_email_counters(session: Session, email: str) -> None:
    # Use o mesmo bloqueio dos fluxos de login e recuperação, inclusive se a linha
    # ainda não existir. A exclusão chama isto antes de travar a conta.
    for scope in ("", "forgot:", "reset:"):
        _lock_counter(session, "email", f"{scope}{email}")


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


def reserve_login(session: Session, ip: str, email: str, now: datetime) -> int:
    """Conta a tentativa de login antes de conferir a senha (#165). Devolve 0 se reservou, ou
    os segundos de espera se o IP ou o e-mail já estão no limite (aí nada muda).

    Um comando só soma 1 nos dois contadores, e só se nenhum estiver no limite: o limite
    continua exato mesmo com logins simultâneos. Quem chama faz o commit logo em seguida,
    então a linha do IP fica travada por uma ida ao banco, e não durante o Argon2.
    """
    keys = {_key("ip", ip): IP_LIMIT, _key("email", email): EMAIL_LIMIT}
    active = LoginAttempt.expires_at > now
    limit = case({key: value for key, value in keys.items()}, value=LoginAttempt.key)
    stmt = insert(LoginAttempt).values(  # IP antes do e-mail: a mesma ordem de trava de sempre
        [{"key": key, "failures": 1, "expires_at": now + WINDOW} for key in keys]
    )
    counted = session.scalars(
        stmt.on_conflict_do_update(
            index_elements=[LoginAttempt.key],
            # As mesmas regras do `record_failure`, feitas pelo banco na própria linha.
            set_={
                "failures": case((active, LoginAttempt.failures + 1), else_=1),
                "expires_at": case(
                    (and_(active, LoginAttempt.failures > 0), LoginAttempt.expires_at),
                    else_=now + WINDOW,
                ),
                "updated_at": func.now(),
            },
            where=or_(~active, LoginAttempt.failures < limit),
        ).returning(LoginAttempt.key)
    ).all()
    if len(counted) == len(keys):
        return 0
    session.rollback()  # um dos dois estava no limite: a tentativa não conta em nenhum
    counters = {
        row.key: row
        for row in session.scalars(select(LoginAttempt).where(LoginAttempt.key.in_(keys)))
    }
    # Um contador que ainda não existe (e-mail novo, com o IP no limite) conta como zerado.
    ip_counter, email_counter = (
        counters.get(key) or LoginAttempt(key=key, failures=0, expires_at=now) for key in keys
    )
    return max(retry_after(ip_counter, email_counter, now), 1)


def release_login(session: Session, ip: str, email: str, now: datetime) -> None:
    """Senha certa: desfaz a tentativa reservada no IP e zera o contador do e-mail."""
    session.execute(
        update(LoginAttempt)
        .where(LoginAttempt.key == _key("ip", ip))
        .values(failures=func.greatest(LoginAttempt.failures - 1, 0))
    )
    session.execute(
        update(LoginAttempt)
        .where(LoginAttempt.key == _key("email", email))
        .values(failures=0, expires_at=now)
    )
