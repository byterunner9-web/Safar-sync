"""The bridge between the FastAPI app and the Condense pipeline.

Two modes, selected by PIPELINE_MODE:

``condense``
    The backend publishes the raw event to the team's Kafka topic. Condense
    consumes it (Kafka input connector), runs the enrich and corridor
    transforms, and delivers the result back through its HTTP output connector
    to ``POST /api/pipeline/callback``.

``local``
    Development fallback. The *same* transform modules that Condense builds into
    containers are executed in-process, so the UI and the routing logic can be
    exercised without cluster credentials. The app labels this clearly in the
    UI and in ``/api/pipeline/stats`` so a demo never claims Condense processed
    something it did not.
"""
from __future__ import annotations

import json
import logging
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.models import Alert, PipelineEvent, RoadReport, Trip, Vehicle
from app.services.ws_hub import hub

log = logging.getLogger("safar.pipeline")

ROOT = Path(__file__).resolve().parents[3]
for _sub in ("safar_enrich", "safar_corridor", "safar_sos"):
    _path = str(ROOT / "pipeline" / "transforms" / _sub)
    if _path not in sys.path:
        sys.path.insert(0, _path)

import corridor as corridor_transform  # noqa: E402
import enrich as enrich_transform  # noqa: E402
import sos as sos_transform  # noqa: E402

ENGINE = corridor_transform.CorridorEngine()
SOS_ENGINE = sos_transform.SOSEngine()
_producer = None


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def prime_engine(db: Session) -> int:
    """Seed the transform's trip state from the database.

    The corridor transform is stateful, so before any report can be matched the
    open trips (with their corridor geometry) must exist on the stream. On the
    real cluster this happens naturally as each driver starts a trip; locally we
    replay the current open trips once.
    """
    if ENGINE.trips:
        return len(ENGINE.trips)
    trips = db.scalars(
        select(Trip).where(Trip.status.in_(["active", "delayed", "planned"]))
    ).all()
    registered = 0
    for trip in trips:
        corridor = json.loads(trip.corridor_json or "[]")
        if len(corridor) < 2:
            continue
        ENGINE.process(
            {
                "event_type": "trip_status",
                "event_id": f"prime-{trip.id}",
                "trip_id": trip.id,
                "org_id": trip.org_id,
                "driver_id": trip.driver_id,
                "corridor": corridor,
                "progress": (trip.progress_pct or 0) / 100,
                "status": trip.status if trip.status != "planned" else "active",
            }
        )
        registered += 1
    log.info("primed corridor engine with %s open trips", registered)
    return registered


# --------------------------------------------------------------------------
# Kafka producer (only created in condense mode)
# --------------------------------------------------------------------------
def _get_producer():
    global _producer
    if _producer is not None:
        return _producer
    from kafka import KafkaProducer

    cfg = {
        "bootstrap_servers": [
            s.strip() for s in settings.kafka_bootstrap.split(",") if s.strip()
        ],
        "security_protocol": settings.kafka_security_protocol,
        "linger_ms": 20,
        "acks": "all",
        "retries": 5,
    }
    if settings.kafka_sasl_username:
        cfg.update(
            {
                "sasl_mechanism": settings.kafka_sasl_mechanism,
                "sasl_plain_username": settings.kafka_sasl_username,
                "sasl_plain_password": settings.kafka_sasl_password,
            }
        )
    _producer = KafkaProducer(
        value_serializer=lambda v: json.dumps(v).encode("utf-8"), **cfg
    )
    return _producer


def record_stage(
    db: Session,
    event_id: str,
    stage: str,
    *,
    topic: str = "",
    event_type: str = "",
    processor: str = "",
    latency_ms: float = 0.0,
    payload: dict | None = None,
) -> None:
    existing = db.scalar(
        select(PipelineEvent.id).where(
            PipelineEvent.event_id == event_id, PipelineEvent.stage == stage
        )
    )
    if existing:
        return
    db.add(
        PipelineEvent(
            event_id=event_id,
            stage=stage,
            topic=topic,
            event_type=event_type,
            processor=processor,
            latency_ms=latency_ms,
            payload=json.dumps(payload or {}, default=str)[:4000],
        )
    )
    db.commit()


# --------------------------------------------------------------------------
# Ingest
# --------------------------------------------------------------------------
async def publish_raw(db: Session, event: dict) -> dict:
    """Validate-free entry point: hand the event to the pipeline."""
    event = dict(event)
    event.setdefault("event_id", str(uuid.uuid4()))
    event.setdefault("ts", now_iso())
    event["ingested_at"] = now_iso()

    if not ENGINE.trips:
        prime_engine(db)

    record_stage(
        db,
        event["event_id"],
        "published",
        topic=settings.topics["raw"],
        event_type=event.get("event_type", ""),
        processor="fastapi",
        payload=event,
    )

    if settings.use_kafka:
        try:
            producer = _get_producer()
            producer.send(settings.topics["raw"], event)
            producer.flush(timeout=10)
            await hub.broadcast(
                {
                    "type": "pipeline_event",
                    "stage": "published",
                    "event_type": event.get("event_type"),
                    "event_id": event["event_id"],
                    "topic": settings.topics["raw"],
                    "mode": "condense",
                }
            )
            return {"accepted": True, "mode": "condense", "event_id": event["event_id"]}
        except Exception as exc:  # broker down: fall back visibly, never silently
            log.exception("kafka publish failed")
            await hub.broadcast(
                {
                    "type": "pipeline_event",
                    "stage": "error",
                    "detail": f"Kafka publish failed: {exc}",
                    "event_id": event["event_id"],
                    "mode": "condense",
                }
            )
            return {
                "accepted": False,
                "mode": "condense",
                "error": "Kafka publish failed — pipeline unreachable",
                "event_id": event["event_id"],
            }

    outputs = run_local(db, event)
    return {
        "accepted": True,
        "mode": "local",
        "event_id": event["event_id"],
        "outputs": len(outputs),
    }


def run_local(db: Session, event: dict) -> list[dict]:
    """Execute the same transform modules Condense runs as containers."""
    started = time.perf_counter()
    enriched = enrich_transform.enrich(event)
    outputs: list[dict] = []
    if not enriched:
        record_stage(
            db,
            event.get("event_id", ""),
            "dlq",
            topic=settings.topics["dlq"],
            event_type=event.get("event_type", ""),
            processor="local:enrich-dlq",
            latency_ms=(time.perf_counter() - started) * 1000,
            payload={"dlq_reason": "validation_failed", "raw_event": event},
        )
        return outputs

    for record in enriched:
        outputs.extend(ENGINE.process(record))
        outputs.extend(SOS_ENGINE.process(record))

    latency = (time.perf_counter() - started) * 1000
    record_stage(
        db,
        event.get("event_id", ""),
        "processed",
        topic=settings.topics["enriched"],
        event_type=event.get("event_type", ""),
        processor="local:enrich+corridor",
        latency_ms=latency,
        payload={"outputs": outputs},
    )
    for out in outputs:
        apply_output(db, out, source="local")
    return outputs


# --------------------------------------------------------------------------
# Output handling (shared by local runner and the Condense callback)
# --------------------------------------------------------------------------
def apply_output(db: Session, out: dict, *, source: str) -> dict | None:
    kind = out.get("event_type")

    if kind in {"route_alert", "sos_alert"}:
        is_sos = kind == "sos_alert"
        exists = db.scalar(
            select(Alert).where(
                Alert.event_id == str(out.get("event_id")),
                Alert.trip_id == out.get("trip_id"),
            )
        )
        if exists:
            return None
        alert = Alert(
            org_id=out.get("org_id"),
            trip_id=out.get("trip_id"),
            driver_id=out.get("driver_id"),
            category=out.get("category", "breakdown" if is_sos else "alert"),
            severity=out.get("severity", "critical" if is_sos else "medium"),
            title=out.get("title", "SOS alert" if is_sos else "Route alert"),
            message=out.get("message", ""),
            lat=out.get("lat"),
            lng=out.get("lng"),
            event_id=str(out.get("event_id")),
            distance_km=out.get("distance_from_route_km"),
            source="condense" if source == "condense" else "local",
        )
        db.add(alert)
        db.commit()
        db.refresh(alert)
        # One source report can alert several trips, so the audit key includes
        # the trip — otherwise the second insert collides with the first.
        record_stage(
            db,
            f"{out.get('event_id')}#t{out.get('trip_id')}",
            "sos" if is_sos else "alert",
            topic=settings.topics["sos"] if is_sos else settings.topics["alerts"],
            event_type=kind,
            processor=f"{source}:{'sos' if is_sos else 'corridor'}",
            payload=out,
        )
        return {"alert_id": alert.id, "trip_id": alert.trip_id, "driver_id": alert.driver_id,
                "org_id": alert.org_id, "severity": alert.severity, "title": alert.title,
                "message": alert.message, "category": alert.category}

    if kind == "telemetry":
        trip_id = out.get("trip_id")
        if trip_id:
            trip = db.get(Trip, int(trip_id))
            if trip:
                trip.progress_pct = float(out.get("progress", trip.progress_pct))
                if trip.status == "planned":
                    trip.status = "active"
                if out.get("lat") is not None:
                    vehicle = db.get(Vehicle, trip.vehicle_id)
                    if vehicle:
                        vehicle.last_lat = out["lat"]
                        vehicle.last_lng = out.get("lng")
                        vehicle.last_ping = datetime.now(timezone.utc)
                db.commit()
        return {"trip_id": trip_id, "progress": out.get("progress")}

    if kind == "corridor_report":
        report = db.scalar(
            select(RoadReport).where(RoadReport.event_id == str(out.get("event_id")))
        )
        if report:
            report.confirmations = int(out.get("corroborations", report.confirmations))
            report.verified = bool(out.get("confirmed"))
            db.commit()
        return {"event_id": out.get("event_id"), "confirmations": out.get("corroborations")}

    return None


async def handle_callback(db: Session, payload: dict) -> dict:
    """Entry point for Condense's HTTP output connector."""
    events = payload.get("events")
    if events is None:
        events = [payload]

    applied: list[dict] = []
    for out in events:
        if not isinstance(out, dict):
            continue
        kind = out.get("event_type")
        is_sos = kind == "sos_alert"
        record_stage(
            db,
            str(out.get("event_id") or out.get("source_event_id") or ""),
            "processed",
            topic=settings.topics["sos"] if is_sos else settings.topics["alerts"],
            event_type=str(kind or ""),
            processor="condense",
            payload=out,
        )
        result = apply_output(db, out, source="condense")

        if kind in {"route_alert", "sos_alert"}:
            await hub.broadcast_scoped(
                {
                    "type": "alert",
                    "alert": result,
                    "scope_trip_id": out.get("trip_id"),
                },
                org_id=out.get("org_id"),
                driver_id=out.get("driver_id"),
            )
        else:
            await hub.broadcast_scoped(
                {"type": "telemetry", "data": result, "scope_trip_id": out.get("trip_id")},
                org_id=out.get("org_id"),
                driver_id=out.get("driver_id"),
            )
        await hub.broadcast(
            {
                "type": "pipeline_event",
                "stage": "sos" if is_sos else ("alert" if kind == "route_alert" else "processed"),
                "event_type": kind,
                "event_id": out.get("event_id"),
                "mode": "condense",
            }
        )
        applied.append(result or {})

    return {"applied": len(applied)}
