import os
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
	TokenResponse,
	UserResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])

SECRET_KEY = os.getenv("SECRET_KEY", "local-development-secret-key-change-me")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60
password_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer_scheme = HTTPBearer(auto_error=False)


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
	if user is None:
		raise unauthorized
	return user


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(data: RegisterRequest, db: Session = Depends(get_db)):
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
	)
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
	return user


@router.post("/login", response_model=TokenResponse)
def login(data: LoginRequest, db: Session = Depends(get_db)):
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

	expires_at = datetime.now(timezone.utc) + timedelta(
		minutes=ACCESS_TOKEN_EXPIRE_MINUTES
	)
	access_token = jwt.encode(
		{"sub": str(user.id), "exp": expires_at},
		SECRET_KEY,
		algorithm=ALGORITHM,
	)
	return TokenResponse(access_token=access_token, user=user)
