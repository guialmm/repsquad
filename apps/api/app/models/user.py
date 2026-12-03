from sqlalchemy import CheckConstraint, String, text
from sqlalchemy.orm import Mapped, mapped_column, validates

from app.db import Base
from app.models.mixins import TimestampMixin


class User(TimestampMixin, Base):
    """Pessoa com conta no app.

    A tabela se chama `app_user` porque `user` é palavra reservada no Postgres
    (`SELECT * FROM user` devolve o usuário do banco, não a tabela).
    Só o hash da senha é guardado, nunca a senha.
    """

    __tablename__ = "app_user"
    __table_args__ = (
        CheckConstraint("weight_unit IN ('kg', 'lb')", name="ck_app_user_weight_unit"),
        CheckConstraint(
            "default_rest_seconds BETWEEN 0 AND 3600", name="ck_app_user_default_rest_seconds"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # Sempre em minúsculas e sem espaços (ver normalize_email): é a chave do login.
    email: Mapped[str] = mapped_column(String(320), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    password_hash: Mapped[str] = mapped_column(String(255))

    session_version: Mapped[int] = mapped_column(server_default=text("0"))

    # Preferências (#66). A carga continua guardada sempre em kg: a unidade só muda a tela.
    weight_unit: Mapped[str] = mapped_column(String(2), server_default=text("'kg'"))
    # Descanso que o cronômetro usa quando o exercício não tem um próprio (até 1 hora).
    default_rest_seconds: Mapped[int] = mapped_column(server_default=text("90"))

    @validates("email")
    def normalize_email(self, _key: str, email: str | None) -> str | None:
        return email.strip().lower() if email is not None else None
