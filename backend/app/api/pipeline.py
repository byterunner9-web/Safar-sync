from __future__ import annotations

import asyncio
import hmac
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.core.security import get_current_user, require_roles
from app.models.models import PipelineEvent, Trip, User
from app.services import pipeline_service
from app.services.ws_hub import hub

router = APIRouter(prefix="/api/pipeline", tags=["pipeline"])


class CallbackIn(BaseModel):
    """Accepts either a single processed event or a batch from Condense."""

    events: list[dict] | None = None
    event_type: str | None = None
    event_id: str | None = None


@router.post("/callback")
async def condense_callback(
    payload: dict,
    db: Session = Depends(get_db),
    x_pipeline_secret: str | None = Header(default=None, alias="X-Pipeline-Secret"),
):
    """Delivery target for the Condense HTTP output connectors.

    When ``PIPELINE_CALLBACK_SECRET`` is configured, requests must include a
    matching ``X-Pipeline-Secret`` header.
    """
    expected = settings.pipeline_callback_secret
    if expected and not hmac.compare_digest(x_pipeline_secret or "", expected):
        raise HTTPException(status_code=401, detail="Invalid pipeline secret")
    result = await pipeline_service.handle_callback(db, payload)
    return {"ok": True, **result}


@router.get("/stats")
def stats(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    published = db.scalar(select(func.count(PipelineEvent.id)).where(PipelineEvent.stage == "published")) or 0
    processed = db.scalar(select(func.count(PipelineEvent.id)).where(PipelineEvent.stage == "processed")) or 0
    alerts = db.scalar(select(func.count(PipelineEvent.id)).where(PipelineEvent.stage == "alert")) or 0
    avg_latency = db.scalar(
        select(func.avg(PipelineEvent.latency_ms)).where(PipelineEvent.stage == "processed")
    )

    return {
        "mode": "condense" if settings.use_kafka else "local",
        "connected": hub.count,
        "team_prefix": settings.team_prefix,
        "topics": settings.topics,
        "counts": {"published": published, "processed": processed, "alerts": alerts},
        "avg_latency_ms": round(avg_latency, 2) if avg_latency else 0.0,
        "transform_state": pipeline_service.ENGINE.snapshot(),
        "stages": [
            {"name": "FastAPI ingest", "detail": "validates + publishes", "kind": "app"},
            {"name": "Kafka input", "detail": settings.topics["raw"], "kind": "condense"},
            {"name": "safar-enrich", "detail": "validate · normalise · geocell", "kind": "transform"},
            {"name": "safar-corridor", "detail": "corridor match · corroborate · route", "kind": "transform"},
            {"name": "safar-sos", "detail": "breakdown · critical P1/P2 fast-track", "kind": "transform"},
            {"name": "Kafka output", "detail": f"{settings.topics['alerts']} · {settings.topics['sos']} · {settings.topics['dlq']}", "kind": "condense"},
            {"name": "HTTP output connectors", "detail": "/api/pipeline/callback", "kind": "condense"},
        ],
    }


@router.get("/events")
def events(limit: int = 60, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(PipelineEvent).order_by(PipelineEvent.id.desc()).limit(limit)).all()
    return [
        {
            "id": e.id,
            "event_id": e.event_id,
            "stage": e.stage,
            "topic": e.topic,
            "event_type": e.event_type,
            "processor": e.processor,
            "latency_ms": round(e.latency_ms, 2),
            "created_at": e.created_at,
        }
        for e in rows
    ]


@router.post("/demo")
async def run_demo(user: User = Depends(require_roles("admin", "fleet_owner")), db: Session = Depends(get_db)):
    """Scripted scenario used in the demo video: one parking report, then a
    closure corroborated by three drivers on the Bengaluru–Chennai corridor."""
    pipeline_service.prime_engine(db)
    trip = db.scalar(select(Trip).where(Trip.status.in_(["active", "delayed"])).order_by(Trip.id))
    if trip is None:
        trip = db.scalar(select(Trip).order_by(Trip.id))
    if trip is None:
        return {"ok": False, "error": "No trips seeded"}

    results = []
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    base = {
        "trip_id": trip.id,
        "org_id": trip.org_id,
        "driver_id": trip.driver_id,
        "ts": now,
    }

    events = [
        {
            **base,
            "event_type": "parking_update",
            "event_id": str(uuid.uuid4()),
            "category": "parking",
            "facility_id": 2,
            "available_spaces": 0,
            "status": "FULL",
            "lat": 13.05,
            "lng": 77.85,
            "severity": "high",
        },
        *[
            {
                **base,
                "event_type": "road_report",
                "event_id": str(uuid.uuid4()),
                "category": "closure",
                "description": "Lane closed for repair near Chittoor bypass",
                "lat": 13.20 + i * 0.001,
                "lng": 79.09 + i * 0.001,
                "severity": "medium",
            }
            for i in range(3)
        ],
        {
            **base,
            "event_type": "warehouse_queue",
            "event_id": str(uuid.uuid4()),
            "category": "warehouse",
            "warehouse_id": 1,
            "warehouse_name": "Chennai Port Yard",
            "queue_len": 11,
            "waiting_min": 145.0,
            "lat": 13.10,
            "lng": 80.29,
            "severity": "high",
        },
    ]

    for event in events:
        try:
            results.append(await pipeline_service.publish_raw(db, event))
        except Exception as exc:  # one bad record must not abort the scenario
            db.rollback()
            results.append({"accepted": False, "error": str(exc)})
        await asyncio.sleep(0.35)

    return {"ok": True, "trip_id": trip.id, "events": len(results), "results": results}
