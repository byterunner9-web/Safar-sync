from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import get_current_user, require_roles
from app.models.models import Alert, Driver, RoadReport, Trip, User
from app.services import pipeline_service

router = APIRouter(prefix="/api", tags=["events"])


class RoadReportIn(BaseModel):
    category: str = Field(description="closure|congestion|obstruction|fuel_price|parking|warehouse")
    lat: float
    lng: float
    description: str = ""
    severity: str = "medium"
    trip_id: int | None = None


@router.post("/road-reports", status_code=201)
async def create_road_report(
    payload: RoadReportIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    driver = db.scalar(select(Driver).where(Driver.user_id == user.id))
    trip = db.get(Trip, payload.trip_id) if payload.trip_id else None
    if trip is None and driver:
        trip = db.scalar(
            select(Trip).where(Trip.driver_id == driver.id, Trip.status.in_(["active", "delayed"]))
        )

    event_id = str(uuid.uuid4())
    report = RoadReport(
        event_id=event_id,
        reporter_id=user.id,
        reporter_name=user.full_name,
        category=payload.category,
        description=payload.description,
        lat=payload.lat,
        lng=payload.lng,
        corridor=f"{trip.origin_name}–{trip.dest_name}" if trip else "",
        severity=payload.severity,
    )
    db.add(report)
    db.commit()

    event = {
        "event_type": "road_report",
        "event_id": event_id,
        "category": payload.category,
        "description": payload.description,
        "severity": payload.severity,
        "lat": payload.lat,
        "lng": payload.lng,
        "trip_id": trip.id if trip else None,
        "org_id": trip.org_id if trip else (driver.org_id if driver else None),
        "driver_id": driver.id if driver else None,
        "reporter_name": user.full_name,
        "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    result = await pipeline_service.publish_raw(db, event)
    return {"report_id": report.id, "event_id": event_id, **result}


@router.get("/road-reports")
def list_reports(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(RoadReport).order_by(RoadReport.id.desc()).limit(80)).all()
    return [
        {
            "id": r.id,
            "event_id": r.event_id,
            "category": r.category,
            "description": r.description,
            "lat": r.lat,
            "lng": r.lng,
            "corridor": r.corridor,
            "severity": r.severity,
            "confirmations": r.confirmations,
            "verified": r.verified,
            "status": r.status,
            "reporter": r.reporter_name,
            "created_at": r.created_at,
        }
        for r in rows
    ]


class ReportStatusIn(BaseModel):
    status: str


@router.post("/road-reports/{report_id}/status")
def set_report_status(
    report_id: int,
    payload: ReportStatusIn,
    user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    if payload.status not in {"active", "resolved", "rejected"}:
        raise HTTPException(400, "status must be active, resolved or rejected")
    report = db.get(RoadReport, report_id)
    if not report:
        raise HTTPException(404, "Report not found")
    report.status = payload.status
    db.commit()
    return {"ok": True, "id": report.id, "status": report.status}


class GenericEventIn(BaseModel):
    event_type: str
    payload: dict = {}


@router.post("/events", status_code=202)
async def inject_event(
    payload: GenericEventIn,
    user: User = Depends(require_roles("admin", "fleet_owner")),
    db: Session = Depends(get_db),
):
    event = dict(payload.payload)
    event["event_type"] = payload.event_type
    event.setdefault("event_id", str(uuid.uuid4()))
    return await pipeline_service.publish_raw(db, event)


class AlertReadIn(BaseModel):
    read: bool = True


@router.post("/alerts/{alert_id}/read")
def mark_read(alert_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    alert = db.get(Alert, alert_id)
    if not alert:
        raise HTTPException(404, "Alert not found")
    return {"ok": True, "id": alert.id}
