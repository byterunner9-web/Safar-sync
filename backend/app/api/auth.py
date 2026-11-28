from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.models.models import Driver, User

router = APIRouter(prefix="/api/auth", tags=["auth"])


class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    full_name: str
    role: str = "driver"
    phone: str = ""
    org_id: int | None = None


class LoginIn(BaseModel):
    email: EmailStr
    password: str


def _profile(db: Session, user: User) -> dict:
    driver = db.scalar(select(Driver).where(Driver.user_id == user.id))
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "org_id": user.org_id,
        "phone": user.phone,
        "language": user.language,
        "driver_id": driver.id if driver else None,
    }


@router.post("/register", status_code=201)
def register(payload: RegisterIn, db: Session = Depends(get_db)):
    if payload.role not in {"driver", "fleet_owner"}:
        raise HTTPException(400, "role must be driver or fleet_owner")
    if db.scalar(select(User).where(User.email == payload.email)):
        raise HTTPException(409, "An account with that email already exists")
    if len(payload.password) < 8:
        raise HTTPException(400, "Password must be at least 8 characters")

    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name,
        role=payload.role,
        phone=payload.phone,
        org_id=payload.org_id,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    if user.role == "driver" and user.org_id:
        db.add(
            Driver(
                user_id=user.id,
                org_id=user.org_id,
                name=user.full_name,
                phone=user.phone,
            )
        )
        db.commit()

    return {"access_token": create_access_token(user), "token_type": "bearer", "user": _profile(db, user)}


@router.post("/login")
def login(payload: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(401, "Incorrect email or password")
    if not user.is_active:
        raise HTTPException(403, "Account disabled")
    return {"access_token": create_access_token(user), "token_type": "bearer", "user": _profile(db, user)}


@router.get("/me")
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _profile(db, user)
