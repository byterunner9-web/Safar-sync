"""SAFAR SYNC data model.

SQLite for local dev/demo, PostgreSQL in deployment (DATABASE_URL).
Kept intentionally flat: this is a hackathon pipeline demo, not a schema
you would ship to production unchanged.
"""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Organization(Base):
    __tablename__ = "organizations"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    city: Mapped[str] = mapped_column(String(80), default="Bengaluru")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    vehicles: Mapped[list["Vehicle"]] = relationship(back_populates="org")
    drivers: Mapped[list["Driver"]] = relationship(back_populates="org")


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(24), default="")
    role: Mapped[str] = mapped_column(String(20), default="driver")  # driver|fleet_owner|admin
    org_id: Mapped[int | None] = mapped_column(ForeignKey("organizations.id"), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    language: Mapped[str] = mapped_column(String(8), default="en")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Driver(Base):
    __tablename__ = "drivers"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(24), default="")
    address: Mapped[str] = mapped_column(String(255), default="")
    license_no: Mapped[str] = mapped_column(String(40), default="")
    license_expiry: Mapped[str] = mapped_column(String(20), default="")
    experience_years: Mapped[int] = mapped_column(Integer, default=0)
    emergency_contact: Mapped[str] = mapped_column(String(60), default="")
    rating: Mapped[float] = mapped_column(Float, default=4.5)
    on_time_pct: Mapped[float] = mapped_column(Float, default=92.0)
    completion_pct: Mapped[float] = mapped_column(Float, default=96.0)
    trips_completed: Mapped[int] = mapped_column(Integer, default=0)
    assigned_vehicle_id: Mapped[int | None] = mapped_column(ForeignKey("vehicles.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    org: Mapped[Organization] = relationship(back_populates="drivers")
    vehicle: Mapped["Vehicle | None"] = relationship(
        back_populates="driver", foreign_keys=[assigned_vehicle_id]
    )


class Vehicle(Base):
    __tablename__ = "vehicles"

    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    reg_no: Mapped[str] = mapped_column(String(20), unique=True)
    make_model: Mapped[str] = mapped_column(String(80), default="Tata Prima 4028")
    vtype: Mapped[str] = mapped_column(String(40), default="Multi-axle truck")
    year: Mapped[int] = mapped_column(Integer, default=2021)
    capacity_tons: Mapped[float] = mapped_column(Float, default=28.0)
    height_m: Mapped[float] = mapped_column(Float, default=3.9)
    width_m: Mapped[float] = mapped_column(Float, default=2.5)
    length_m: Mapped[float] = mapped_column(Float, default=12.0)
    axles: Mapped[int] = mapped_column(Integer, default=4)
    fuel_type: Mapped[str] = mapped_column(String(16), default="Diesel")
    odometer_km: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(20), default="available")
    last_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    last_lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    last_ping: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    org: Mapped[Organization] = relationship(back_populates="vehicles")
    driver: Mapped["Driver | None"] = relationship(
        back_populates="vehicle", foreign_keys="Driver.assigned_vehicle_id", uselist=False
    )
    documents: Mapped[list["VehicleDocument"]] = relationship(back_populates="vehicle")


class VehicleDocument(Base):
    __tablename__ = "vehicle_documents"

    id: Mapped[int] = mapped_column(primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"), index=True)
    doc_type: Mapped[str] = mapped_column(String(40))
    number: Mapped[str] = mapped_column(String(60), default="")
    expiry_date: Mapped[str] = mapped_column(String(20), default="")
    status: Mapped[str] = mapped_column(String(20), default="valid")
    file_url: Mapped[str] = mapped_column(String(255), default="")

    vehicle: Mapped[Vehicle] = relationship(back_populates="documents")


class Trip(Base):
    __tablename__ = "trips"

    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    driver_id: Mapped[int] = mapped_column(ForeignKey("drivers.id"), index=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"), index=True)
    origin_name: Mapped[str] = mapped_column(String(80))
    origin_lat: Mapped[float] = mapped_column(Float)
    origin_lng: Mapped[float] = mapped_column(Float)
    dest_name: Mapped[str] = mapped_column(String(80))
    dest_lat: Mapped[float] = mapped_column(Float)
    dest_lng: Mapped[float] = mapped_column(Float)
    cargo: Mapped[str] = mapped_column(String(120), default="General cargo")
    status: Mapped[str] = mapped_column(String(20), default="planned")  # planned|active|delayed|completed
    planned_km: Mapped[float] = mapped_column(Float, default=0.0)
    progress_pct: Mapped[float] = mapped_column(Float, default=0.0)
    est_fuel_l: Mapped[float] = mapped_column(Float, default=0.0)
    revenue: Mapped[float] = mapped_column(Float, default=0.0)
    started_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    eta: Mapped[str] = mapped_column(String(40), default="")
    delay_min: Mapped[int] = mapped_column(Integer, default=0)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    corridor_json: Mapped[str] = mapped_column(Text, default="[]")

    driver: Mapped[Driver] = relationship()
    vehicle: Mapped[Vehicle] = relationship()


class Alert(Base):
    __tablename__ = "alerts"

    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int | None] = mapped_column(ForeignKey("organizations.id"), nullable=True)
    trip_id: Mapped[int | None] = mapped_column(ForeignKey("trips.id"), nullable=True)
    driver_id: Mapped[int | None] = mapped_column(ForeignKey("drivers.id"), nullable=True)
    category: Mapped[str] = mapped_column(String(40))
    severity: Mapped[str] = mapped_column(String(16), default="info")
    title: Mapped[str] = mapped_column(String(160))
    message: Mapped[str] = mapped_column(Text, default="")
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    event_id: Mapped[str] = mapped_column(String(80), default="", index=True)
    distance_km: Mapped[float | None] = mapped_column(Float, nullable=True)
    source: Mapped[str] = mapped_column(String(40), default="condense")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Facility(Base):
    __tablename__ = "facilities"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    ftype: Mapped[str] = mapped_column(String(30), index=True)  # fuel|parking|restaurant|rest|repair|towing
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    city: Mapped[str] = mapped_column(String(60), default="")
    highway: Mapped[str] = mapped_column(String(40), default="")
    price_info: Mapped[str] = mapped_column(String(80), default="")
    hours: Mapped[str] = mapped_column(String(60), default="24x7")
    phone: Mapped[str] = mapped_column(String(24), default="")
    truck_friendly: Mapped[bool] = mapped_column(Boolean, default=True)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    quality_score: Mapped[float] = mapped_column(Float, default=4.0)
    reviews_count: Mapped[int] = mapped_column(Integer, default=0)
    last_update: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class ParkingUpdate(Base):
    __tablename__ = "parking_updates"

    id: Mapped[int] = mapped_column(primary_key=True)
    facility_id: Mapped[int] = mapped_column(ForeignKey("facilities.id"), index=True)
    available_spaces: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(16), default="OPEN")
    reported_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class FacilityReview(Base):
    __tablename__ = "facility_reviews"

    id: Mapped[int] = mapped_column(primary_key=True)
    facility_id: Mapped[int] = mapped_column(ForeignKey("facilities.id"), index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    rating: Mapped[int] = mapped_column(Integer, default=5)
    cleanliness: Mapped[int] = mapped_column(Integer, default=4)
    safety: Mapped[int] = mapped_column(Integer, default=4)
    comment: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(16), default="published")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class RoadReport(Base):
    __tablename__ = "road_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    reporter_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    reporter_name: Mapped[str] = mapped_column(String(80), default="")
    category: Mapped[str] = mapped_column(String(40))  # closure|congestion|obstruction|fuel_price|parking|breakdown|warehouse
    description: Mapped[str] = mapped_column(Text, default="")
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    corridor: Mapped[str] = mapped_column(String(60), default="")
    severity: Mapped[str] = mapped_column(String(16), default="medium")
    confirmations: Mapped[int] = mapped_column(Integer, default=1)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(16), default="active")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Warehouse(Base):
    __tablename__ = "warehouses"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    city: Mapped[str] = mapped_column(String(60), default="")
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    bays: Mapped[int] = mapped_column(Integer, default=6)
    contact: Mapped[str] = mapped_column(String(24), default="")


class WarehouseQueue(Base):
    __tablename__ = "warehouse_queues"

    id: Mapped[int] = mapped_column(primary_key=True)
    warehouse_id: Mapped[int] = mapped_column(ForeignKey("warehouses.id"), index=True)
    queue_len: Mapped[int] = mapped_column(Integer, default=0)
    avg_service_min: Mapped[float] = mapped_column(Float, default=35.0)
    waiting_min: Mapped[float] = mapped_column(Float, default=0.0)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class FuelLog(Base):
    __tablename__ = "fuel_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    trip_id: Mapped[int | None] = mapped_column(ForeignKey("trips.id"), nullable=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"), index=True)
    driver_id: Mapped[int | None] = mapped_column(ForeignKey("drivers.id"), nullable=True)
    litres: Mapped[float] = mapped_column(Float, default=0.0)
    price_per_litre: Mapped[float] = mapped_column(Float, default=0.0)
    odometer_km: Mapped[float] = mapped_column(Float, default=0.0)
    station: Mapped[str] = mapped_column(String(120), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Expense(Base):
    __tablename__ = "expenses"

    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    trip_id: Mapped[int | None] = mapped_column(ForeignKey("trips.id"), nullable=True)
    vehicle_id: Mapped[int | None] = mapped_column(ForeignKey("vehicles.id"), nullable=True)
    category: Mapped[str] = mapped_column(String(30))  # fuel|toll|salary|parking|maintenance|other
    amount: Mapped[float] = mapped_column(Float, default=0.0)
    note: Mapped[str] = mapped_column(String(160), default="")
    status: Mapped[str] = mapped_column(String(16), default="approved")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class SalaryRecord(Base):
    __tablename__ = "salary_records"

    id: Mapped[int] = mapped_column(primary_key=True)
    driver_id: Mapped[int] = mapped_column(ForeignKey("drivers.id"), index=True)
    period: Mapped[str] = mapped_column(String(20))
    base: Mapped[float] = mapped_column(Float, default=0.0)
    deductions: Mapped[float] = mapped_column(Float, default=0.0)
    net: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(16), default="paid")
    paid_on: Mapped[str] = mapped_column(String(20), default="")


class ReturnLoad(Base):
    __tablename__ = "return_loads"

    id: Mapped[int] = mapped_column(primary_key=True)
    origin: Mapped[str] = mapped_column(String(60))
    dest: Mapped[str] = mapped_column(String(60))
    cargo_type: Mapped[str] = mapped_column(String(80))
    weight_tons: Mapped[float] = mapped_column(Float, default=0.0)
    offered_price: Mapped[float] = mapped_column(Float, default=0.0)
    pickup_date: Mapped[str] = mapped_column(String(20), default="")
    status: Mapped[str] = mapped_column(String(16), default="open")
    org_id: Mapped[int | None] = mapped_column(ForeignKey("organizations.id"), nullable=True)
    distance_km: Mapped[float] = mapped_column(Float, default=0.0)


class DeliveryProof(Base):
    __tablename__ = "delivery_proofs"

    id: Mapped[int] = mapped_column(primary_key=True)
    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id"), index=True)
    received_by: Mapped[str] = mapped_column(String(80), default="")
    note: Mapped[str] = mapped_column(Text, default="")
    photo_url: Mapped[str] = mapped_column(String(255), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class PipelineEvent(Base):
    """Audit trail of every event that crossed the pipeline."""

    __tablename__ = "pipeline_events"
    __table_args__ = (UniqueConstraint("event_id", "stage", name="uq_pipeline_event_stage"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[str] = mapped_column(String(80), index=True)
    stage: Mapped[str] = mapped_column(String(20))  # published|processed|alert
    topic: Mapped[str] = mapped_column(String(120), default="")
    event_type: Mapped[str] = mapped_column(String(40), default="")
    processor: Mapped[str] = mapped_column(String(60), default="")
    latency_ms: Mapped[float] = mapped_column(Float, default=0.0)
    payload: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    action: Mapped[str] = mapped_column(String(60))
    entity: Mapped[str] = mapped_column(String(40), default="")
    entity_id: Mapped[str] = mapped_column(String(40), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
