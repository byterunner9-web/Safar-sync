from __future__ import annotations

import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import get_current_user, require_roles
from app.models.models import (
    Alert,
    Driver,
    Expense,
    FuelLog,
    Organization,
    SalaryRecord,
    Trip,
    User,
    Vehicle,
    VehicleDocument,
)

router = APIRouter(prefix="/api", tags=["fleet"])


def _org_scope(user: User) -> int:
    if user.org_id is None:
        raise HTTPException(400, "This account is not linked to an organisation")
    return user.org_id


@router.get("/fleet/overview")
def overview(user: User = Depends(require_roles("fleet_owner", "admin")), db: Session = Depends(get_db)):
    org_id = _org_scope(user)
    org = db.get(Organization, org_id)

    vehicles = db.scalars(select(Vehicle).where(Vehicle.org_id == org_id)).all()
    drivers = db.scalars(select(Driver).where(Driver.org_id == org_id)).all()
    trips = db.scalars(select(Trip).where(Trip.org_id == org_id)).all()

    by_status: dict[str, int] = {}
    for v in vehicles:
        by_status[v.status] = by_status.get(v.status, 0) + 1

    trip_status: dict[str, int] = {}
    for t in trips:
        trip_status[t.status] = trip_status.get(t.status, 0) + 1

    fuel_total = (
        db.scalar(
            select(func.coalesce(func.sum(FuelLog.litres * FuelLog.price_per_litre), 0.0))
            .join(Vehicle, Vehicle.id == FuelLog.vehicle_id)
            .where(Vehicle.org_id == org_id)
        )
        or 0.0
    )
    expense_total = (
        db.scalar(select(func.coalesce(func.sum(Expense.amount), 0.0)).where(Expense.org_id == org_id))
        or 0.0
    )
    revenue = sum(t.revenue for t in trips if t.status == "completed")

    expiring = 0
    for doc in db.scalars(select(VehicleDocument)).all():
        veh = db.get(Vehicle, doc.vehicle_id)
        if veh and veh.org_id == org_id and doc.status in {"expiring", "expired"}:
            expiring += 1

    return {
        "org": {"id": org.id, "name": org.name, "city": org.city} if org else None,
        "vehicles": {
            "total": len(vehicles),
            "on_trip": by_status.get("on_trip", 0),
            "available": by_status.get("available", 0),
            "maintenance": by_status.get("maintenance", 0),
            "idle": by_status.get("idle", 0),
        },
        "drivers": {"total": len(drivers)},
        "trips": {
            "total": len(trips),
            "active": trip_status.get("active", 0),
            "completed": trip_status.get("completed", 0),
            "delayed": trip_status.get("delayed", 0),
            "planned": trip_status.get("planned", 0),
        },
        "money": {
            "fuel_spend": round(fuel_total, 2),
            "total_expenses": round(expense_total, 2),
            "revenue": round(revenue, 2),
            "margin": round(revenue - expense_total, 2),
        },
        "documents_expiring": expiring,
        "utilisation_pct": round(
            (len([t for t in trips if t.status in {"active", "completed"}]) / len(trips) * 100)
            if trips
            else 0.0,
            1,
        ),
        "alerts_unread": db.scalar(
            select(func.count(Alert.id)).where(Alert.org_id == org_id)
        )
        or 0,
    }


@router.get("/vehicles")
def list_vehicles(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role == "driver":
        driver = db.scalar(select(Driver).where(Driver.user_id == user.id))
        if driver and driver.assigned_vehicle_id:
            vehicle = db.get(Vehicle, driver.assigned_vehicle_id)
            rows = [vehicle] if vehicle else []
        else:
            rows = []
    else:
        org_id = _org_scope(user)
        rows = db.scalars(select(Vehicle).where(Vehicle.org_id == org_id)).all()

    out = []
    for v in rows:
        driver = db.scalar(select(Driver).where(Driver.assigned_vehicle_id == v.id))
        docs = db.scalars(select(VehicleDocument).where(VehicleDocument.vehicle_id == v.id)).all()
        out.append(
            {
                "id": v.id,
                "reg_no": v.reg_no,
                "make_model": v.make_model,
                "vtype": v.vtype,
                "year": v.year,
                "capacity_tons": v.capacity_tons,
                "height_m": v.height_m,
                "axles": v.axles,
                "fuel_type": v.fuel_type,
                "odometer_km": v.odometer_km,
                "status": v.status,
                "last_lat": v.last_lat,
                "last_lng": v.last_lng,
                "last_ping": v.last_ping,
                "driver": driver.name if driver else None,
                "driver_id": driver.id if driver else None,
                "documents": [
                    {
                        "doc_type": d.doc_type,
                        "number": d.number,
                        "expiry_date": d.expiry_date,
                        "status": d.status,
                    }
                    for d in docs
                ],
            }
        )
    return out


@router.get("/drivers")
def list_drivers(user: User = Depends(require_roles("fleet_owner", "admin")), db: Session = Depends(get_db)):
    org_id = _org_scope(user)
    rows = db.scalars(select(Driver).where(Driver.org_id == org_id)).all()
    out = []
    for d in rows:
        vehicle = db.get(Vehicle, d.assigned_vehicle_id) if d.assigned_vehicle_id else None
        active_trip = db.scalar(
            select(Trip).where(Trip.driver_id == d.id, Trip.status.in_(["active", "delayed"]))
        )
        salary = db.scalar(
            select(SalaryRecord).where(SalaryRecord.driver_id == d.id).order_by(SalaryRecord.period.desc())
        )
        out.append(
            {
                "id": d.id,
                "name": d.name,
                "phone": d.phone,
                "license_no": d.license_no,
                "license_expiry": d.license_expiry,
                "experience_years": d.experience_years,
                "rating": d.rating,
                "on_time_pct": d.on_time_pct,
                "completion_pct": d.completion_pct,
                "trips_completed": d.trips_completed,
                "vehicle": vehicle.reg_no if vehicle else None,
                "active_trip": active_trip.id if active_trip else None,
                "last_salary": {
                    "period": salary.period,
                    "net": salary.net,
                    "status": salary.status,
                }
                if salary
                else None,
            }
        )
    return out


@router.get("/trips")
def list_trips(
    status: str | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(Trip)
    if user.role == "driver":
        driver = db.scalar(select(Driver).where(Driver.user_id == user.id))
        if not driver:
            return []
        stmt = stmt.where(Trip.driver_id == driver.id)
    else:
        stmt = stmt.where(Trip.org_id == _org_scope(user))
    if status:
        stmt = stmt.where(Trip.status == status)

    rows = db.scalars(stmt.order_by(Trip.id.desc())).all()
    out = []
    for t in rows:
        driver = db.get(Driver, t.driver_id)
        vehicle = db.get(Vehicle, t.vehicle_id)
        out.append(
            {
                "id": t.id,
                "origin": t.origin_name,
                "destination": t.dest_name,
                "origin_coords": [t.origin_lat, t.origin_lng],
                "dest_coords": [t.dest_lat, t.dest_lng],
                "status": t.status,
                "cargo": t.cargo,
                "planned_km": t.planned_km,
                "progress_pct": t.progress_pct,
                "eta": t.eta,
                "delay_min": t.delay_min,
                "revenue": t.revenue,
                "driver": driver.name if driver else "",
                "driver_id": t.driver_id,
                "vehicle": vehicle.reg_no if vehicle else "",
                "vehicle_id": t.vehicle_id,
                "corridor": json.loads(t.corridor_json or "[]"),
                "started_at": t.started_at,
                "completed_at": t.completed_at,
            }
        )
    return out


@router.get("/analytics/fleet")
def analytics(user: User = Depends(require_roles("fleet_owner", "admin")), db: Session = Depends(get_db)):
    org_id = _org_scope(user)
    trips = db.scalars(select(Trip).where(Trip.org_id == org_id)).all()
    expenses = db.scalars(select(Expense).where(Expense.org_id == org_id)).all()
    vehicles = db.scalars(select(Vehicle).where(Vehicle.org_id == org_id)).all()

    by_category: dict[str, float] = {}
    by_month: dict[str, dict[str, float]] = {}
    for e in expenses:
        by_category[e.category] = by_category.get(e.category, 0.0) + e.amount
        key = e.created_at.strftime("%b")
        bucket = by_month.setdefault(key, {"expense": 0.0, "revenue": 0.0})
        bucket["expense"] += e.amount
    for t in trips:
        if t.completed_at:
            key = t.completed_at.strftime("%b")
            by_month.setdefault(key, {"expense": 0.0, "revenue": 0.0})["revenue"] += t.revenue

    per_vehicle = []
    for v in vehicles:
        fuel = db.scalars(select(FuelLog).where(FuelLog.vehicle_id == v.id)).all()
        litres = sum(f.litres for f in fuel)
        km = sum(t.planned_km for t in trips if t.vehicle_id == v.id and t.status == "completed")
        per_vehicle.append(
            {
                "vehicle": v.reg_no,
                "km": round(km, 1),
                "litres": round(litres, 1),
                "kmpl": round(km / litres, 2) if litres else 0.0,
                "cost": round(sum(f.litres * f.price_per_litre for f in fuel), 2),
            }
        )

    return {
        "expense_by_category": [{"category": k, "amount": round(v, 2)} for k, v in by_category.items()],
        "monthly": [
            {"month": k, "expense": round(v["expense"], 2), "revenue": round(v["revenue"], 2)}
            for k, v in by_month.items()
        ],
        "per_vehicle": sorted(per_vehicle, key=lambda r: r["km"], reverse=True),
        "on_time_pct": round(
            (
                len([t for t in trips if t.status == "completed"])
                / max(1, len([t for t in trips if t.status in {"completed", "delayed"}]))
            )
            * 100,
            1,
        ),
    }


@router.get("/expenses")
def expenses(user: User = Depends(require_roles("fleet_owner", "admin")), db: Session = Depends(get_db)):
    org_id = _org_scope(user)
    rows = db.scalars(select(Expense).where(Expense.org_id == org_id).order_by(Expense.id.desc())).all()
    return [
        {
            "id": e.id,
            "category": e.category,
            "amount": e.amount,
            "note": e.note,
            "trip_id": e.trip_id,
            "vehicle_id": e.vehicle_id,
            "status": e.status,
            "created_at": e.created_at,
        }
        for e in rows
    ]


@router.get("/salaries")
def salaries(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role == "driver":
        driver = db.scalar(select(Driver).where(Driver.user_id == user.id))
        if not driver:
            return []
        rows = db.scalars(select(SalaryRecord).where(SalaryRecord.driver_id == driver.id)).all()
    else:
        org_id = _org_scope(user)
        rows = db.scalars(
            select(SalaryRecord)
            .join(Driver, Driver.id == SalaryRecord.driver_id)
            .where(Driver.org_id == org_id)
        ).all()
    return [
        {
            "id": s.id,
            "driver_id": s.driver_id,
            "period": s.period,
            "base": s.base,
            "deductions": s.deductions,
            "net": s.net,
            "status": s.status,
            "paid_on": s.paid_on,
        }
        for s in rows
    ]


@router.get("/alerts")
def alerts(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    stmt = select(Alert)
    if user.role == "driver":
        driver = db.scalar(select(Driver).where(Driver.user_id == user.id))
        stmt = stmt.where(Alert.driver_id == (driver.id if driver else -1))
    elif user.role == "fleet_owner":
        stmt = stmt.where(Alert.org_id == _org_scope(user))
    rows = db.scalars(stmt.order_by(Alert.id.desc()).limit(60)).all()
    return [
        {
            "id": a.id,
            "trip_id": a.trip_id,
            "category": a.category,
            "severity": a.severity,
            "title": a.title,
            "message": a.message,
            "lat": a.lat,
            "lng": a.lng,
            "distance_km": a.distance_km,
            "source": a.source,
            "created_at": a.created_at,
        }
        for a in rows
    ]
