
from datetime import datetime, timedelta, timezone
import hashlib
import logging
import os
import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session


from backend.auth_schemas import (
    RegisterRequest,
    RegisterResponse,
    UserResponse,
    BusinessResponse,
    LoginRequest,
    LoginResponse,
    ChangePasswordRequest,
    ChangePasswordResponse,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    ResetPasswordRequest,
    ResetPasswordResponse,
)

from backend.database import get_db
from backend.models import User, Business, BusinessMember, PasswordResetToken
from backend.security import hash_password, verify_password, create_access_token
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from backend.security import decode_access_token
import jwt


router = APIRouter(prefix="/auth", tags=["Authentication"])
bearer_scheme = HTTPBearer()
logger = logging.getLogger(__name__)

PASSWORD_RESET_EXPIRE_MINUTES = 30
FRONTEND_BASE_URL = (
    os.getenv("FRONTEND_URL") or "http://localhost:3000"
).rstrip("/")


def _hash_reset_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _is_dev_mode() -> bool:
    env = (
        os.getenv("ENVIRONMENT") or os.getenv("APP_ENV") or "development"
    ).strip().lower()
    return env in {"dev", "development", "local"}

def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: Session = Depends(get_db),
):
    token = credentials.credentials

    try:
        payload = decode_access_token(token)
        user_id = int(payload["sub"])

    except (jwt.InvalidTokenError, KeyError, TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.query(User).filter(User.id == user_id).first()

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User no longer exists.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return user



@router.post(
    "/register",
    response_model=RegisterResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    data: RegisterRequest,
    db: Session = Depends(get_db),
):
    existing_user = (
        db.query(User)
        .filter(User.email == data.email)
        .first()
    )

    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=data.email,
        password_hash=hash_password(data.password),
    )

    requested_role = data.role.upper()
    if requested_role == "MEMBER":
        business = (
            db.query(Business)
            .filter(func.lower(Business.business_name) == data.business_name.lower())
            .first()
        )
        if business is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No workspace found with that business name.",
            )
        membership_role = "member"
        membership_status = "PENDING"
    else:
        business = Business(
            business_name=data.business_name,
        )
        membership_role = "owner"
        membership_status = "APPROVED"

    try:
        db.add(user)
        if requested_role != "MEMBER":
            db.add(business)
        db.flush()

        membership = BusinessMember(
            user_id=user.id,
            business_id=business.id,
            role=membership_role,
            status=membership_status,
        )

        db.add(membership)
        db.commit()

        db.refresh(user)
        db.refresh(business)

    except IntegrityError:
        db.rollback()

        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Unable to create account. The email may already be registered.",
        )

    access_token = create_access_token(user_id=user.id)

    return RegisterResponse(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
        business=BusinessResponse.model_validate(business),
        membership_status=membership_status,
    )



@router.post(
    "/login",
    response_model=LoginResponse,
    status_code=status.HTTP_200_OK,
)
def login(
    data: LoginRequest,
    db: Session = Depends(get_db),
):
    user = (
        db.query(User)
        .filter(User.email == data.email)
        .first()
    )

    if not user or not verify_password(
        data.password,
        user.password_hash,
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    access_token = create_access_token(user_id=user.id)

    return LoginResponse(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )
    


@router.get(
    "/me",
    response_model=UserResponse,
)
def get_me(
    current_user: User = Depends(get_current_user),
):
    return current_user


@router.post(
    "/change-password",
    response_model=ChangePasswordResponse,
)
def change_password(
    data: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(data.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    if data.new_password != data.confirm_password:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="New password and confirmation do not match.",
        )

    if data.new_password == data.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from your current password.",
        )

    current_user.password_hash = hash_password(data.new_password)
    db.commit()

    return ChangePasswordResponse(message="Password updated successfully.")


@router.post(
    "/forgot-password",
    response_model=ForgotPasswordResponse,
    status_code=status.HTTP_200_OK,
)
def forgot_password(
    data: ForgotPasswordRequest,
    db: Session = Depends(get_db),
):
    generic_message = (
        "If an account with that email exists, a password reset link has been generated."
    )
    user = db.query(User).filter(User.email == data.email).first()
    if user is None:
        return ForgotPasswordResponse(message=generic_message)

    raw_token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(
        minutes=PASSWORD_RESET_EXPIRE_MINUTES
    )

    reset_record = PasswordResetToken(
        user_id=user.id,
        token_hash=_hash_reset_token(raw_token),
        expires_at=expires_at,
        used=False,
    )
    db.add(reset_record)
    db.commit()

    reset_url = f"{FRONTEND_BASE_URL}/reset-password?token={raw_token}"
    logger.info(
        "Password reset link for user_id=%s: %s",
        user.id,
        reset_url,
    )

    return ForgotPasswordResponse(
        message=generic_message,
        dev_reset_url=reset_url if _is_dev_mode() else None,
    )


@router.post(
    "/reset-password",
    response_model=ResetPasswordResponse,
    status_code=status.HTTP_200_OK,
)
def reset_password(
    data: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    token_hash = _hash_reset_token(data.token.strip())
    record = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token_hash == token_hash)
        .first()
    )

    now = datetime.now(timezone.utc)
    if record is None or record.used:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token.",
        )

    expires_at = (
        record.expires_at.replace(tzinfo=timezone.utc)
        if record.expires_at.tzinfo is None
        else record.expires_at
    )
    if expires_at <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token.",
        )

    user = db.query(User).filter(User.id == record.user_id).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token.",
        )

    user.password_hash = hash_password(data.new_password)
    record.used = True
    db.commit()

    return ResetPasswordResponse(
        message="Password has been reset successfully. You can now sign in."
    )

