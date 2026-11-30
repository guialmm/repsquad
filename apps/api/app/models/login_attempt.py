from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.mixins import TimestampMixin


class LoginAttempt(TimestampMixin, Base):
    """Contador temporário com chave email:<sha256> ou ip:<sha256>.

    Guarda o hash do identificador em vez do e-mail ou IP em texto puro.
    """

    __tablename__ = "login_attempt"
    __table_args__ = (CheckConstraint("failures >= 0", name="ck_login_attempt_failures"),)

    key: Mapped[str] = mapped_column(String(70), primary_key=True)
    failures: Mapped[int]
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
