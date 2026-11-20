import logging
import os
import random
import string
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.user import (
	LoginRequest,
	RegisterRequest,
	ResendOTPRequest,
	TokenResponse,
	UserResponse,
	VerifyEmailRequest,
	ForgotPasswordRequest,
	ResetPasswordRequest,
)
from app.services.email_service import send_otp_email, send_password_reset_email

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["auth"])

SECRET_KEY = os.getenv("SECRET_KEY", "local-development-secret-key-change-me")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60
OTP_EXPIRE_MINUTES = 10

password_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer_scheme = HTTPBearer(auto_error=False)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _generate_otp() -> str:
	"""Sinh mã OTP ngẫu nhiên 6 chữ số."""
	return "".join(random.choices(string.digits, k=6))


def _set_otp(user: User) -> str:
	"""Gán OTP mới cho user và trả về mã đó."""
	otp = _generate_otp()
	user.otp_code = otp
	user.otp_expires_at = datetime.now(timezone.utc) + timedelta(minutes=OTP_EXPIRE_MINUTES)
	return otp


def _set_password_reset_otp(user: User) -> str:
	otp = _generate_otp()
	user.password_reset_code = otp
	user.password_reset_expires_at = datetime.now(timezone.utc) + timedelta(minutes=OTP_EXPIRE_MINUTES)
	user.password_reset_attempts = 0
	return otp


def _as_utc(value: datetime | None) -> datetime | None:
	if value is not None and value.tzinfo is None:
		return value.replace(tzinfo=timezone.utc)
	return value


# ---------------------------------------------------------------------------
# Auth dependency
# ---------------------------------------------------------------------------

def get_current_user(
	credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
	db: Session = Depends(get_db),
) -> User:
	unauthorized = HTTPException(
		status_code=status.HTTP_401_UNAUTHORIZED,
		detail="Invalid or expired authentication token",
		headers={"WWW-Authenticate": "Bearer"},
	)
	if credentials is None:
		raise unauthorized

	try:
		payload = jwt.decode(credentials.credentials, SECRET_KEY, algorithms=[ALGORITHM])
		user_id = int(payload["sub"])
	except (JWTError, KeyError, TypeError, ValueError):
		raise unauthorized from None

	user = db.get(User, user_id)
	if user is None or payload.get("token_version", 0) != user.token_version:
		raise unauthorized
	return user


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(data: RegisterRequest, db: Session = Depends(get_db)):
	"""Đăng ký tài khoản mới và gửi OTP xác thực qua email (nếu cấu hình SMTP)."""
	existing_user = db.scalar(
		select(User).where(
			or_(User.username == data.username, User.email == data.email)
		)
	)
	if existing_user is not None:
		raise HTTPException(
			status_code=status.HTTP_400_BAD_REQUEST,
			detail="Username or email already registered",
		)

	user = User(
		username=data.username,
		email=data.email,
		password_hash=password_context.hash(data.password),
		is_verified=False,
	)
	# Generate OTP
	otp = _set_otp(user)

	db.add(user)
	try:
		db.commit()
	except IntegrityError:
		db.rollback()
		raise HTTPException(
			status_code=status.HTTP_400_BAD_REQUEST,
			detail="Username or email already registered",
		) from None
	db.refresh(user)

	# Gửi OTP qua email nếu đã cấu hình SMTP (không chặn đăng ký nếu gửi mail lỗi)
	try:
		send_otp_email(user.email, otp)
		print(f"\n[EMAIL SENT] Đã gửi email xác thực đến: {user.email}\n")
	except Exception as exc:
		logger.warning("Không thể gửi email xác thực đến %s: %s", user.email, exc)
		print(f"\n[DEV OTP] Không gửi được qua Gmail ({exc}). Mã OTP của {user.email} là: {otp}\n")

	return user


@router.post("/verify-email", response_model=UserResponse)
def verify_email(data: VerifyEmailRequest, db: Session = Depends(get_db)):
	"""Xác thực tài khoản bằng mã OTP được gửi qua email."""
	user = db.scalar(select(User).where(User.email == data.email))
	if user is None:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Email không tồn tại trong hệ thống",
		)

	if user.is_verified:
		raise HTTPException(
			status_code=status.HTTP_400_BAD_REQUEST,
			detail="Tài khoản đã được xác thực",
		)

	now = datetime.now(timezone.utc)
	otp_expires = user.otp_expires_at
	# Đảm bảo timezone-aware để so sánh
	if otp_expires is not None and otp_expires.tzinfo is None:
		otp_expires = otp_expires.replace(tzinfo=timezone.utc)

	if (
		user.otp_code is None
		or otp_expires is None
		or now > otp_expires
	):
		raise HTTPException(
			status_code=status.HTTP_400_BAD_REQUEST,
			detail="Mã OTP đã hết hạn. Vui lòng yêu cầu gửi lại mã.",
		)

	if user.otp_code != data.otp_code:
		raise HTTPException(
			status_code=status.HTTP_400_BAD_REQUEST,
			detail="Mã OTP không hợp lệ",
		)

	user.is_verified = True
	user.otp_code = None
	user.otp_expires_at = None
	db.commit()
	db.refresh(user)
	return user


@router.post("/resend-otp", status_code=status.HTTP_200_OK)
def resend_otp(data: ResendOTPRequest, db: Session = Depends(get_db)):
	"""Gửi lại mã OTP xác thực cho email đã đăng ký."""
	user = db.scalar(select(User).where(User.email == data.email))
	if user is None:
		raise HTTPException(
			status_code=status.HTTP_404_NOT_FOUND,
			detail="Email không tồn tại trong hệ thống",
		)

	if user.is_verified:
		raise HTTPException(
			status_code=status.HTTP_400_BAD_REQUEST,
			detail="Tài khoản đã được xác thực",
		)

	otp = _set_otp(user)
	db.commit()

	try:
		send_otp_email(user.email, otp)
		print(f"\n[EMAIL SENT] Đã gửi lại mã OTP mới đến: {user.email}\n")
	except RuntimeError as exc:
		raise HTTPException(
			status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
			detail=str(exc),
		) from exc

	return {"message": "Mã OTP mới đã được gửi đến email của bạn"}


@router.post("/login", response_model=TokenResponse)
def login(data: LoginRequest, db: Session = Depends(get_db)):
	"""Đăng nhập. Yêu cầu tài khoản đã xác thực email."""
	user = db.scalar(
		select(User).where(
			or_(
				User.username == data.username_or_email,
				User.email == data.username_or_email,
			)
		)
	)
	if user is None or not password_context.verify(data.password, user.password_hash):
		raise HTTPException(
			status_code=status.HTTP_401_UNAUTHORIZED,
			detail="Invalid username/email or password",
			headers={"WWW-Authenticate": "Bearer"},
		)

	if not user.is_verified:
		raise HTTPException(
			status_code=status.HTTP_403_FORBIDDEN,
			detail="Tài khoản chưa được xác thực. Vui lòng kiểm tra email và nhập mã OTP.",
		)

	expires_at = datetime.now(timezone.utc) + timedelta(
		minutes=ACCESS_TOKEN_EXPIRE_MINUTES
	)
	access_token = jwt.encode(
		{
			"sub": str(user.id),
			"exp": expires_at,
			"token_version": user.token_version,
		},
		SECRET_KEY,
		algorithm=ALGORITHM,
	)
	return TokenResponse(access_token=access_token, user=user)


@router.post("/forgot-password")
def forgot_password(data: ForgotPasswordRequest, db: Session = Depends(get_db)):
	"""Gửi OTP khôi phục mật khẩu mà không làm lộ email có tồn tại hay không."""
	user = db.scalar(select(User).where(User.email == data.email))
	if user is not None:
		otp = _set_password_reset_otp(user)
		db.commit()
		try:
			send_password_reset_email(user.email, otp)
		except Exception as exc:
			logger.warning("Không thể gửi email khôi phục đến %s: %s", user.email, exc)
			print(f"\n[DEV PASSWORD RESET OTP] Mã OTP của {user.email} là: {otp}\n")

	return {"message": "Nếu email tồn tại, mã khôi phục đã được gửi."}


@router.post("/reset-password")
def reset_password(data: ResetPasswordRequest, db: Session = Depends(get_db)):
	"""Đặt mật khẩu mới bằng OTP khôi phục còn hiệu lực."""
	user = db.scalar(select(User).where(User.email == data.email))
	if user is None or user.password_reset_code is None:
		raise HTTPException(status_code=400, detail="Mã khôi phục không hợp lệ")

	if user.password_reset_attempts >= 5:
		raise HTTPException(status_code=429, detail="Bạn đã nhập sai mã quá nhiều lần")

	expires_at = _as_utc(user.password_reset_expires_at)
	if expires_at is None or datetime.now(timezone.utc) > expires_at:
		user.password_reset_code = None
		user.password_reset_expires_at = None
		user.password_reset_attempts = 0
		db.commit()
		raise HTTPException(status_code=400, detail="Mã khôi phục đã hết hạn")

	if user.password_reset_code != data.otp_code:
		user.password_reset_attempts += 1
		db.commit()
		raise HTTPException(status_code=400, detail="Mã khôi phục không hợp lệ")

	user.password_hash = password_context.hash(data.new_password)
	user.password_reset_code = None
	user.password_reset_expires_at = None
	user.password_reset_attempts = 0
	user.token_version += 1
	db.commit()
	return {"message": "Đặt lại mật khẩu thành công."}


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
	"""Lấy thông tin tài khoản người dùng đang đăng nhập."""
	return current_user
