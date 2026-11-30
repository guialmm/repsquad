from datetime import datetime

from sqlalchemy import DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.mixins import TimestampMixin


class LoginAttempt(TimestampMixin, Base):
    __tablename__ = "login_attempt"

    key: Mapped[str] = mapped_column(String(70), primary_key=True)
    failures: Mapped[int]
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
