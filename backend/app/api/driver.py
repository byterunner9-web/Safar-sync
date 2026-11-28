from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.core.security import get_current_user
from app.models.models import (
    Alert,
    DeliveryProof,
    Driver,
    Expense,
    Facility,
    FuelLog,
    Trip,
    User,
    Vehicle,
)
from app.services import pipeline_service
from app.services.ws_hub import hub

router = APIRouter(prefix="/api", tags=["driver"])


def _driver_of(db: Session, user: User) -> Driver:
    driver = db.scalar(select(Driver).where(Driver.user_id == user.id))
    if not driver:
        raise HTTPException(404, "No driver profile is linked to this account")
    return driver


@router.get("/driver/profile")
def profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    driver = _driver_of(db, user)
    vehicle = db.get(Vehicle, driver.assigned_vehicle_id) if driver.assigned_vehicle_id else None
    trip = db.scalar(
        select(Trip).where(Trip.driver_id == driver.id, Trip.status.in_(["active", "delayed"]))
        .order_by(Trip.id.desc())
    )
    return {
        "id": driver.id,
        "name": driver.name,
        "phone": driver.phone,
        "license_no": driver.license_no,
        "license_expiry": driver.license_expiry,
        "experience_years": driver.experience_years,
        "rating": driver.rating,
        "on_time_pct": driver.on_time_pct,
        "completion_pct": driver.completion_pct,
        "trips_completed": driver.trips_completed,
        "emergency_contact": driver.emergency_contact,
        "vehicle": {
            "id": vehicle.id,
            "reg_no": vehicle.reg_no,
            "make_model": vehicle.make_model,
            "capacity_tons": vehicle.capacity_tons,
            "height_m": vehicle.height_m,
            "axles": vehicle.axles,
        }
        if vehicle
        else None,
        "active_trip_id": trip.id if trip else None,
    }


class ProgressIn(BaseModel):
    lat: float
    lng: float
    progress: float | None = None
    speed_kmph: float | None = None


@router.post("/trips/{trip_id}/progress")
async def push_progress(
    trip_id: int,
    payload: ProgressIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    trip = db.get(Trip, trip_id)
    if not trip:
        raise HTTPException(404, "Trip not found")
    driver = db.scalar(select(Driver).where(Driver.user_id == user.id))
    if user.role == "driver" and (not driver or trip.driver_id != driver.id):
        raise HTTPException(403, "This trip belongs to another driver")

    progress = payload.progress
    if progress is None:
        progress = _estimate_progress(trip, payload.lat, payload.lng)

    event = {
        "event_type": "gps",
        "event_id": str(uuid.uuid4()),
        "trip_id": trip.id,
        "org_id": trip.org_id,
        "driver_id": trip.driver_id,
        "lat": payload.lat,
        "lng": payload.lng,
        "progress": round(progress, 4),
        "status": "active",
        "corridor": json.loads(trip.corridor_json or "[]"),
        "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    result = await pipeline_service.publish_raw(db, event)

    vehicle = db.get(Vehicle, trip.vehicle_id)
    if vehicle:
        vehicle.last_lat, vehicle.last_lng = payload.lat, payload.lng
        vehicle.last_ping = datetime.now(timezone.utc)
        db.commit()

    await hub.broadcast_scoped(
        {
            "type": "trip_progress",
            "trip_id": trip.id,
            "progress": round(progress, 4),
            "lat": payload.lat,
            "lng": payload.lng,
            "scope_trip_id": trip.id,
        },
        org_id=trip.org_id,
        driver_id=trip.driver_id,
    )
    return {"ok": True, "trip_id": trip.id, "progress": round(progress, 4), **result}


class StatusIn(BaseModel):
    status: str
    note: str = ""


@router.post("/trips/{trip_id}/status")
async def set_status(
    trip_id: int,
    payload: StatusIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.status not in {"planned", "active", "delayed", "completed"}:
        raise HTTPException(400, "Unknown status")
    trip = db.get(Trip, trip_id)
    if not trip:
        raise HTTPException(404, "Trip not found")
    driver = db.scalar(select(Driver).where(Driver.user_id == user.id))
    if user.role == "driver" and (not driver or trip.driver_id != driver.id):
        raise HTTPException(403, "This trip belongs to another driver")

    trip.status = payload.status
    if payload.status == "active":
        trip.started_at = trip.started_at or datetime.now(timezone.utc)
        vehicle = db.get(Vehicle, trip.vehicle_id)
        if vehicle:
            vehicle.status = "on_trip"
    if payload.status == "completed":
        trip.completed_at = datetime.now(timezone.utc)
        trip.progress_pct = 100.0
        vehicle = db.get(Vehicle, trip.vehicle_id)
        if vehicle:
            vehicle.status = "available"
        if driver:
            driver.trips_completed += 1
    if payload.status == "delayed":
        trip.delay_min += 30
        vehicle = db.get(Vehicle, trip.vehicle_id)
        if vehicle:
            vehicle.status = "on_trip"
    db.commit()

    await hub.broadcast_scoped(
        {"type": "trip_status", "trip_id": trip.id, "status": trip.status, "scope_trip_id": trip.id},
        org_id=trip.org_id,
        driver_id=trip.driver_id,
    )
    return {"ok": True, "trip_id": trip.id, "status": trip.status}


class ProofIn(BaseModel):
    received_by: str
    note: str = ""


@router.post("/trips/{trip_id}/proof")
def proof(
    trip_id: int,
    payload: ProofIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    trip = db.get(Trip, trip_id)
    if not trip:
        raise HTTPException(404, "Trip not found")
    record = DeliveryProof(trip_id=trip_id, received_by=payload.received_by, note=payload.note)
    db.add(record)
    trip.status = "completed"
    trip.progress_pct = 100.0
    trip.completed_at = datetime.now(timezone.utc)
    db.commit()
    return {"ok": True, "proof_id": record.id}


class FuelIn(BaseModel):
    trip_id: int | None = None
    vehicle_id: int
    litres: float
    price_per_litre: float
    odometer_km: float = 0
    station: str = ""


@router.post("/fuel-logs")
async def add_fuel(payload: FuelIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    trip = db.get(Trip, payload.trip_id) if payload.trip_id else None
    vehicle = db.get(Vehicle, payload.vehicle_id)
    if not vehicle:
        raise HTTPException(404, "Vehicle not found")
    driver = db.scalar(select(Driver).where(Driver.user_id == user.id))

    log = FuelLog(
        trip_id=payload.trip_id,
        vehicle_id=payload.vehicle_id,
        driver_id=driver.id if driver else None,
        litres=payload.litres,
        price_per_litre=payload.price_per_litre,
        odometer_km=payload.odometer_km,
        station=payload.station,
    )
    db.add(log)
    total = payload.litres * payload.price_per_litre
    db.add(
        Expense(
            org_id=vehicle.org_id or (trip.org_id if trip else 1),
            trip_id=payload.trip_id,
            vehicle_id=payload.vehicle_id,
            category="fuel",
            amount=round(total, 2),
            note=f"{payload.litres} L @ {payload.price_per_litre}/L",
        )
    )
    if payload.odometer_km:
        vehicle.odometer_km = payload.odometer_km
    db.commit()

    await hub.broadcast_scoped(
        {"type": "expense", "trip_id": payload.trip_id, "amount": round(total, 2)},
        org_id=vehicle.org_id,
        driver_id=driver.id if driver else None,
    )
    return {"ok": True, "fuel_log_id": log.id, "total": round(total, 2)}


class BreakdownIn(BaseModel):
    lat: float
    lng: float
    problem: str
    trip_id: int | None = None
    note: str = ""


@router.post("/breakdowns")
async def request_breakdown(
    payload: BreakdownIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    driver = db.scalar(select(Driver).where(Driver.user_id == user.id))
    trip = db.get(Trip, payload.trip_id) if payload.trip_id else None

    near = _nearest(db, "repair", payload.lat, payload.lng, limit=3)
    event = {
        "event_type": "breakdown",
        "event_id": str(uuid.uuid4()),
        "category": "breakdown",
        "lat": payload.lat,
        "lng": payload.lng,
        "severity": "high",
        "description": payload.problem,
        "trip_id": trip.id if trip else None,
        "org_id": trip.org_id if trip else (driver.org_id if driver else None),
        "driver_id": driver.id if driver else None,
        "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    await pipeline_service.publish_raw(db, event)
    return {"ok": True, "event_id": event["event_id"], "nearby_help": near}


def _nearest(db: Session, ftype: str, lat: float, lng: float, limit: int = 5) -> list[dict]:
    from app.pipeline import geo as geo_mod

    rows = db.scalars(select(Facility).where(Facility.ftype == ftype)).all()
    scored = [
        (
            geo_mod.haversine_km(lat, lng, f.lat, f.lng),
            {
                "id": f.id,
                "name": f.name,
                "phone": f.phone,
                "distance_km": round(geo_mod.haversine_km(lat, lng, f.lat, f.lng), 1),
                "hours": f.hours,
            },
        )
        for f in rows
    ]
    scored.sort(key=lambda r: r[0])
    return [r[1] for r in scored[:limit]]


def _estimate_progress(trip: Trip, lat: float, lng: float) -> float:
    from app.pipeline import geo as geo_mod

    corridor = json.loads(trip.corridor_json or "[]")
    if not corridor:
        return trip.progress_pct / 100
    _, along = geo_mod.project_on_corridor(lat, lng, corridor)
    return along
