import hmac
import json
import logging
import secrets
from datetime import datetime, timedelta
from typing import Annotated
from urllib.request import Request as OutboundRequest
from urllib.request import urlopen

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import rate_limit
from app.auth.schemas import ForgotPasswordRequest, ResetPasswordRequest, canonical_email
from app.config import settings
from app.db import get_session
from app.models import PasswordReset, User
from app.security import hash_password

router = APIRouter(prefix="/auth", tags=["autenticação"])
logger = logging.getLogger(__name__)
Db = Annotated[Session, Depends(get_session)]
INVALID_CODE = "Código inválido ou expirado."
CODE_LIFETIME = timedelta(minutes=15)


def generate_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def expires_at(now: datetime) -> datetime:
    return now + CODE_LIFETIME


def code_digest(user_id: int, code: str) -> str:
    message = f"password-reset:{user_id}:{code}".encode()
    return hmac.digest(settings.jwt_secret.encode(), message, "sha256").hex()


def send_code(email: str, code: str) -> bool:
    if not settings.resend_api_key or not settings.password_reset_from_email:
        return False
    request = OutboundRequest(
        "https://api.resend.com/emails",
        data=json.dumps(
            {
                "from": settings.password_reset_from_email,
                "to": [email],
                "subject": "Recuperação de senha do RepSquad",
                "text": f"Seu código é {code}. Ele vale por 15 minutos.",
            }
        ).encode(),
        headers={
            "Authorization": f"Bearer {settings.resend_api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urlopen(request, timeout=5):  # noqa: S310  # URL HTTPS fixa do Resend.
            return True
    except OSError:
        logger.warning("Falha no envio do e-mail de recuperação.")
        return False


def _limited(session: Session, request: Request, email: str, scope: str) -> int:
    ip = request.client.host if request.client else "unknown"
    counters = rate_limit.lock_counters(session, ip, email, scope=scope)
    now = rate_limit.login_now()
    wait = rate_limit.retry_after(*counters, now)
    if not wait:
        for counter in counters:
            rate_limit.record_failure(counter, now)
    return wait


def _lock_user(session: Session, email: str | None) -> User | None:
    if email is None:
        return None
    return session.scalar(
        select(User).where(User.email == email, User.deleted_at.is_(None)).with_for_update()
    )


def _issue_code(session: Session, email: str | None) -> None:
    # A sessão de escopo request permanece aberta até a tarefa de background terminar.
    # O bloqueio serializa o envio e a troca com outros pedidos e com o consumo do código.
    with session.begin():
        user = _lock_user(session, email)
        if user is None:
            return
        code = generate_code()
        if not send_code(user.email, code):
            return
        reset = session.get(PasswordReset, user.id)
        if reset is None:
            reset = PasswordReset(user_id=user.id)
            session.add(reset)
        reset.code_hash = code_digest(user.id, code)
        reset.expires_at = expires_at(rate_limit.login_now())
        reset.attempts = 0
        reset.deleted_at = None


@router.post("/forgot-password", status_code=202)
def forgot_password(
    data: ForgotPasswordRequest, request: Request, background: BackgroundTasks, session: Db
) -> dict[str, str]:
    """Solicita um código sem revelar se o endereço tem conta."""
    email = canonical_email(data.email)
    wait = _limited(session, request, email or data.email.casefold(), "forgot:")
    session.commit()
    if not wait:
        background.add_task(_issue_code, session, email)
    return {"message": "Se o e-mail estiver cadastrado, enviaremos um código."}


@router.post(
    "/reset-password",
    status_code=204,
    responses={400: {"description": INVALID_CODE}},
)
def reset_password(data: ResetPasswordRequest, request: Request, session: Db) -> None:
    """Troca a senha, consome o código e invalida os tokens anteriores."""
    email = canonical_email(data.email)
    wait = _limited(session, request, email or data.email.casefold(), "reset:")
    if wait:
        session.commit()
        # Mesmo resultado do código bloqueado, inclusive para e-mail inexistente.
        raise HTTPException(400, INVALID_CODE)
    user = _lock_user(session, email)
    reset = session.get(PasswordReset, user.id) if user else None
    now = rate_limit.login_now()
    if (
        user is not None
        and reset is not None
        and reset.deleted_at is None
        and now < reset.expires_at
        and reset.attempts < rate_limit.EMAIL_LIMIT
    ):
        if hmac.compare_digest(reset.code_hash, code_digest(user.id, data.code)):
            user.password_hash = hash_password(data.password)
            user.session_version += 1
            reset.deleted_at = now
            session.commit()
            return
        reset.attempts += 1
    session.commit()
    raise HTTPException(400, INVALID_CODE)
