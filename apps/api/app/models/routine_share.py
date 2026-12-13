from sqlalchemy import ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.mixins import TimestampMixin


class RoutineShare(TimestampMixin, Base):
    """Código que permite a outra pessoa copiar uma rotina. Parar de compartilhar = `deleted_at`."""

    __tablename__ = "routine_share"
    __table_args__ = (
        # Uma rotina tem no máximo um código ativo; depois de parar, pode gerar outro.
        Index(
            "uq_routine_share_active",
            "routine_id",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # CASCADE porque excluir a conta apaga as rotinas de verdade (ver account_delete).
    routine_id: Mapped[int] = mapped_column(ForeignKey("routine.id", ondelete="CASCADE"))
    code: Mapped[str] = mapped_column(String(12), unique=True)
