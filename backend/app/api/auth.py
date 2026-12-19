"""Account creation, rotating refresh sessions and password recovery."""
from datetime import datetime, timedelta, timezone
import hashlib
import logging
import secrets
import smtplib
from email.message import EmailMessage
import threading
import time
from collections import defaultdict, deque

from fastapi import APIRouter, Cookie, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from ..config import get_settings
from ..dependencies import DB
from ..models import PasswordResetToken, RefreshSession, User
from ..security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["Authentication"])
_attempts = defaultdict(deque)
_guard = threading.Lock()
log = logging.getLogger(__name__)


class EmailInput(BaseModel):
    email: str = Field(min_length=5, max_length=254)

    @field_validator("email")
    @classmethod
    def normalize(cls, value: str) -> str:
        value = value.strip().lower()
        if value.count("@") != 1 or "." not in value.split("@")[1] or any(c.isspace() for c in value):
            raise ValueError("Enter a valid email address.")
        return value


class Credentials(EmailInput):
    password: str = Field(min_length=12, max_length=72)


class ResetInput(BaseModel):
    token: str = Field(min_length=32, max_length=128)
    password: str = Field(min_length=12, max_length=72)


def limit(request: Request) -> None:
    key = request.client.host if request.client else "unknown"
    now = time.monotonic()
    with _guard:
        if len(_attempts) > 10000:
            _attempts.clear()
        queue = _attempts[key]
        while queue and queue[0] < now - 60:
            queue.popleft()
        if len(queue) >= 20:
            raise HTTPException(429, "Too many attempts. Try again in a minute.")
        queue.append(now)


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def session(db, response: Response, user: User) -> dict:
    raw = secrets.token_urlsafe(48)
    settings = get_settings()
    db.add(RefreshSession(user_id=user.id, token_hash=digest(raw),
                          expires_at=datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_days)))
    db.commit()
    production = settings.environment == "production"
    response.set_cookie("tradex_refresh", raw, httponly=True, secure=production,
                        samesite="none" if production else "lax", path="/api/auth", max_age=settings.refresh_token_days*86400)
    return {"access_token": create_access_token(user.id), "token_type": "bearer", "email": user.email}


def check_cookie_origin(request: Request) -> None:
    if get_settings().environment == "production":
        origin = request.headers.get("origin", "").rstrip("/")
        if origin not in get_settings().allowed_origins:
            raise HTTPException(403, "Untrusted request origin.")


@router.post("/signup", status_code=201)
def signup(data: Credentials, request: Request, response: Response, db: DB):
    limit(request)
    try:
        hashed = hash_password(data.password)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    user = User(email=data.email, password_hash=hashed)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "An account with this email already exists.") from None
    return session(db, response, user)


@router.post("/login")
def login(data: Credentials, request: Request, response: Response, db: DB):
    limit(request)
    user = db.scalar(select(User).where(User.email == data.email))
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Invalid email or password.")
    return session(db, response, user)


@router.post("/refresh")
def refresh(request: Request, response: Response, db: DB, token: str | None = Cookie(default=None, alias="tradex_refresh")):
    check_cookie_origin(request)
    if not token:
        raise HTTPException(401, "No refresh session.")
    now = datetime.now(timezone.utc)
    row = db.scalar(select(RefreshSession).where(RefreshSession.token_hash == digest(token),
                    RefreshSession.revoked_at.is_(None), RefreshSession.expires_at > now))
    if not row:
        raise HTTPException(401, "Refresh session expired.")
    # Conditional update prevents simultaneous reuse of the same refresh token.
    result = db.execute(update(RefreshSession).where(RefreshSession.id == row.id,
                        RefreshSession.revoked_at.is_(None)).values(revoked_at=now))
    if result.rowcount != 1:
        db.rollback()
        raise HTTPException(401, "Refresh session already used.")
    user = db.get(User, row.user_id)
    if not user:
        db.rollback()
        raise HTTPException(401, "Account unavailable.")
    return session(db, response, user)


@router.post("/logout")
def logout(request: Request, response: Response, db: DB, token: str | None = Cookie(default=None, alias="tradex_refresh")):
    check_cookie_origin(request)
    if token:
        db.execute(update(RefreshSession).where(RefreshSession.token_hash == digest(token))
                   .values(revoked_at=datetime.now(timezone.utc)))
        db.commit()
    response.delete_cookie("tradex_refresh", path="/api/auth")
    return {"ok": True}


@router.post("/forgot-password")
def forgot(data: EmailInput, request: Request, db: DB):
    limit(request)
    user = db.scalar(select(User).where(User.email == data.email))
    result = {"message": "If the account exists, a reset can be issued."}
    if user:
        token = secrets.token_urlsafe(48)
        db.add(PasswordResetToken(user_id=user.id, token_hash=digest(token),
                                 expires_at=datetime.now(timezone.utc)+timedelta(minutes=30)))
        db.commit()
        settings = get_settings()
        # Local presentation mode exposes the token for the reset form.
        if settings.environment != "production":
            result["development_token"] = token
        elif settings.smtp_host and settings.smtp_sender:
            message = EmailMessage()
            message["Subject"] = "Reset your TRADEX password"
            message["From"], message["To"] = settings.smtp_sender, user.email
            message.set_content("Open this link to reset your password within 30 minutes.\n"
                                + settings.public_origin.rstrip("/") + "/reset#token=" + token)
            try:
                with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=8) as smtp:
                    smtp.starttls()
                    if settings.smtp_user:
                        smtp.login(settings.smtp_user, settings.smtp_password)
                    smtp.send_message(message)
            except (OSError, smtplib.SMTPException):
                log.error("Password reset email delivery failed.")
        else:
            log.warning("Password reset requested; configure email delivery for production.")
    return result


@router.post("/reset-password")
def reset(data: ResetInput, request: Request, db: DB):
    limit(request)
    now = datetime.now(timezone.utc)
    row = db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == digest(data.token),
                    PasswordResetToken.used_at.is_(None), PasswordResetToken.expires_at > now))
    if not row:
        raise HTTPException(400, "Invalid or expired reset token.")
    try:
        hashed = hash_password(data.password)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    user = db.get(User, row.user_id)
    if not user:
        raise HTTPException(400, "Account unavailable.")
    user.password_hash = hashed
    row.used_at = now
    db.execute(update(RefreshSession).where(RefreshSession.user_id == user.id).values(revoked_at=now))
    db.commit()
    return {"ok": True}

