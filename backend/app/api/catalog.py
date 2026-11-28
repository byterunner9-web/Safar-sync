from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import get_current_user
from app.models.models import (
    Driver,
    Facility,
    FacilityReview,
    ParkingUpdate,
    ReturnLoad,
    Trip,
    User,
    Warehouse,
    WarehouseQueue,
)
from app.pipeline.geo import haversine_km
from app.services import pipeline_service
from app.services.ws_hub import hub

router = APIRouter(prefix="/api", tags=["catalog"])


@router.get("/facilities")
def facilities(
    ftype: str | None = Query(default=None),
    lat: float | None = None,
    lng: float | None = None,
    limit: int = 30,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(Facility)
    if ftype:
        stmt = stmt.where(Facility.ftype == ftype)
    rows = db.scalars(stmt).all()

    latest: dict[int, ParkingUpdate] = {}
    for upd in db.scalars(select(ParkingUpdate).order_by(ParkingUpdate.id.desc())).all():
        latest.setdefault(upd.facility_id, upd)

    out = []
    for f in rows:
        distance = round(haversine_km(lat, lng, f.lat, f.lng), 1) if lat is not None and lng is not None else None
        upd = latest.get(f.id)
        out.append(
            {
                "id": f.id,
                "name": f.name,
                "type": f.ftype,
                "lat": f.lat,
                "lng": f.lng,
                "city": f.city,
                "highway": f.highway,
                "price_info": f.price_info,
                "hours": f.hours,
                "phone": f.phone,
                "truck_friendly": f.truck_friendly,
                "verified": f.verified,
                "quality_score": f.quality_score,
                "reviews_count": f.reviews_count,
                "last_update": f.last_update,
                "distance_km": distance,
                "parking": {
                    "available_spaces": upd.available_spaces,
                    "status": upd.status,
                    "reported_at": upd.created_at,
                }
                if upd
                else None,
            }
        )
    if lat is not None and lng is not None:
        out.sort(key=lambda r: r["distance_km"])
    return out[:limit]


class ParkingReportIn(BaseModel):
    facility_id: int
    available_spaces: int
    note: str = ""


@router.post("/parking/reports", status_code=201)
async def report_parking(
    payload: ParkingReportIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    facility = db.get(Facility, payload.facility_id)
    if not facility:
        raise HTTPException(404, "Facility not found")
    driver = db.scalar(select(Driver).where(Driver.user_id == user.id))
    trip = (
        db.scalar(
            select(Trip).where(Trip.driver_id == driver.id, Trip.status.in_(["active", "delayed"]))
        )
        if driver
        else None
    )

    status = "FULL" if payload.available_spaces <= 0 else "OPEN"
    db.add(
        ParkingUpdate(
            facility_id=facility.id,
            available_spaces=payload.available_spaces,
            status=status,
            reported_by=user.id,
        )
    )
    facility.last_update = datetime.now(timezone.utc)
    db.commit()

    event_id = str(uuid.uuid4())
    event = {
        "event_type": "parking_update",
        "event_id": event_id,
        "category": "parking",
        "facility_id": facility.id,
        "parking_id": f"PARK{facility.id:03d}",
        "available_spaces": payload.available_spaces,
        "status": status,
        "lat": facility.lat,
        "lng": facility.lng,
        "severity": "high" if status == "FULL" else "low",
        "trip_id": trip.id if trip else None,
        "org_id": trip.org_id if trip else (driver.org_id if driver else None),
        "driver_id": driver.id if driver else None,
        "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    result = await pipeline_service.publish_raw(db, event)
    return {"ok": True, "status": status, "event_id": event_id, **result}


class ReviewIn(BaseModel):
    rating: int
    cleanliness: int = 4
    safety: int = 4
    comment: str = ""


@router.post("/facilities/{facility_id}/reviews", status_code=201)
def add_review(
    facility_id: int,
    payload: ReviewIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    facility = db.get(Facility, facility_id)
    if not facility:
        raise HTTPException(404, "Facility not found")
    review = FacilityReview(
        facility_id=facility_id,
        user_id=user.id,
        rating=max(1, min(5, payload.rating)),
        cleanliness=max(1, min(5, payload.cleanliness)),
        safety=max(1, min(5, payload.safety)),
        comment=payload.comment,
    )
    db.add(review)
    facility.reviews_count += 1
    total = db.scalars(select(FacilityReview).where(FacilityReview.facility_id == facility_id)).all()
    facility.quality_score = round((sum(r.rating for r in total) + payload.rating) / (len(total) + 1), 2)
    db.commit()
    return {"ok": True, "review_id": review.id, "quality_score": facility.quality_score}


@router.get("/facilities/{facility_id}/reviews")
def list_reviews(facility_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.scalars(
        select(FacilityReview).where(FacilityReview.facility_id == facility_id).order_by(FacilityReview.id.desc())
    ).all()
    return [
        {
            "id": r.id,
            "rating": r.rating,
            "cleanliness": r.cleanliness,
            "safety": r.safety,
            "comment": r.comment,
            "status": r.status,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.get("/warehouses")
def warehouses(lat: float | None = None, lng: float | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.scalars(select(Warehouse)).all()
    out = []
    for w in rows:
        q = db.scalar(
            select(WarehouseQueue).where(WarehouseQueue.warehouse_id == w.id).order_by(WarehouseQueue.id.desc())
        )
        out.append(
            {
                "id": w.id,
                "name": w.name,
                "city": w.city,
                "lat": w.lat,
                "lng": w.lng,
                "bays": w.bays,
                "contact": w.contact,
                "queue_len": q.queue_len if q else 0,
                "waiting_min": q.waiting_min if q else 0,
                "avg_service_min": q.avg_service_min if q else 35,
                "updated_at": q.updated_at if q else None,
                "distance_km": round(haversine_km(lat, lng, w.lat, w.lng), 1) if lat is not None else None,
            }
        )
    return out


class QueueIn(BaseModel):
    queue_len: int
    avg_service_min: float = 35.0
    trip_id: int | None = None


@router.post("/warehouses/{warehouse_id}/queue")
async def update_queue(
    warehouse_id: int,
    payload: QueueIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    warehouse = db.get(Warehouse, warehouse_id)
    if not warehouse:
        raise HTTPException(404, "Warehouse not found")

    waiting = round(payload.queue_len * payload.avg_service_min / max(1, warehouse.bays), 1)
    db.add(
        WarehouseQueue(
            warehouse_id=warehouse_id,
            queue_len=payload.queue_len,
            avg_service_min=payload.avg_service_min,
            waiting_min=waiting,
        )
    )
    db.commit()

    trip = db.get(Trip, payload.trip_id) if payload.trip_id else None
    event_id = str(uuid.uuid4())
    event = {
        "event_type": "warehouse_queue",
        "event_id": event_id,
        "category": "warehouse",
        "warehouse_id": warehouse_id,
        "warehouse_name": warehouse.name,
        "queue_len": payload.queue_len,
        "waiting_min": waiting,
        "bays": warehouse.bays,
        "lat": warehouse.lat,
        "lng": warehouse.lng,
        "severity": "high" if waiting > 90 else "medium",
        "trip_id": trip.id if trip else None,
        "org_id": trip.org_id if trip else None,
        "driver_id": trip.driver_id if trip else None,
        "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    result = await pipeline_service.publish_raw(db, event)
    await hub.broadcast(
        {
            "type": "warehouse_queue",
            "warehouse_id": warehouse_id,
            "waiting_min": waiting,
            "queue_len": payload.queue_len,
        }
    )
    return {"ok": True, "waiting_min": waiting, "event_id": event_id, **result}


@router.get("/return-loads")
def return_loads(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(ReturnLoad).where(ReturnLoad.status == "open")).all()
    drivers_vehicle = None
    if user.role == "driver":
        driver = db.scalar(select(Driver).where(Driver.user_id == user.id))
        if driver and driver.assigned_vehicle_id:
            from app.models.models import Vehicle

            drivers_vehicle = db.get(Vehicle, driver.assigned_vehicle_id)

    out = []
    for r in rows:
        compatible = True
        if drivers_vehicle is not None:
            compatible = r.weight_tons <= drivers_vehicle.capacity_tons
        out.append(
            {
                "id": r.id,
                "origin": r.origin,
                "dest": r.dest,
                "cargo_type": r.cargo_type,
                "weight_tons": r.weight_tons,
                "offered_price": r.offered_price,
                "pickup_date": r.pickup_date,
                "distance_km": r.distance_km,
                "compatible": compatible,
                "est_fuel_cost": round(r.distance_km / 3.8 * 92, 0),
            }
        )
    return out
