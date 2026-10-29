from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

if TYPE_CHECKING:
	from app.models.course import Course


class User(Base):
	__tablename__ = "users"

	id: Mapped[int] = mapped_column(primary_key=True)
	username: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
	email: Mapped[str] = mapped_column(String(320), unique=True, nullable=False)
	password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
	is_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
	otp_code: Mapped[str | None] = mapped_column(String(6), nullable=True)
	otp_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
	password_reset_code: Mapped[str | None] = mapped_column(String(6), nullable=True)
	password_reset_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
	password_reset_attempts: Mapped[int] = mapped_column(default=0, nullable=False)
	token_version: Mapped[int] = mapped_column(default=0, nullable=False)
	created_at: Mapped[datetime] = mapped_column(
		DateTime(timezone=True),
		default=lambda: datetime.now(timezone.utc),
		nullable=False,
	)
	courses: Mapped[list["Course"]] = relationship(back_populates="owner")
