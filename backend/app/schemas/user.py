from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class RegisterRequest(BaseModel):
	username: str
	email: EmailStr
	password: str = Field(..., min_length=8)


class LoginRequest(BaseModel):
	username_or_email: str
	password: str


class VerifyEmailRequest(BaseModel):
	email: EmailStr
	otp_code: str = Field(..., min_length=6, max_length=6)


class ResendOTPRequest(BaseModel):
	email: EmailStr


class ForgotPasswordRequest(BaseModel):
	email: EmailStr


class ResetPasswordRequest(BaseModel):
	email: EmailStr
	otp_code: str = Field(..., min_length=6, max_length=6)
	new_password: str = Field(..., min_length=8)


class UserResponse(BaseModel):
	model_config = ConfigDict(from_attributes=True)

	id: int
	username: str
	email: EmailStr
	is_verified: bool
	created_at: datetime


class TokenResponse(BaseModel):
	access_token: str
	token_type: Literal["bearer"] = "bearer"
	user: UserResponse
