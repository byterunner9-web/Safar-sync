"""Demo dataset.

Everything here is synthetic and labelled as such in the UI. The corridor
geometry is real road order (Bengaluru → Chennai via Chittoor) so the
corridor-matching transform produces meaningful distances.
"""
from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.core.db import SessionLocal
from app.core.security import hash_password
from app.models.models import (
    Alert,
    DeliveryProof,
    Driver,
    Expense,
    Facility,
    FacilityReview,
    FuelLog,
    Organization,
    ParkingUpdate,
    PipelineEvent,
    ReturnLoad,
    RoadReport,
    SalaryRecord,
    Trip,
    User,
    Vehicle,
    VehicleDocument,
    Warehouse,
    WarehouseQueue,
)

log = logging.getLogger("safar.seed")

DEMO_PASSWORD = "SafarDemo123"

BLR = (12.9716, 77.5946)
MAA = (13.0827, 80.2707)
HYD = (17.3850, 78.4867)

BLR_MAA = [
    [12.9716, 77.5946],
    [12.9980, 77.6600],
    [13.0350, 77.7500],
    [13.0700, 77.8300],
    [13.1100, 77.9500],
    [13.1400, 78.1300],
    [13.2000, 78.5000],
    [13.2200, 78.8500],
    [13.2100, 79.1000],
    [13.1000, 79.3000],
    [12.9900, 79.5000],
    [12.9300, 79.7000],
    [12.9700, 79.9500],
    [13.0400, 80.1500],
    [13.0827, 80.2707],
]

MAA_BLR = list(reversed(BLR_MAA))


def seed_all() -> None:
    db = SessionLocal()
    try:
        if db.scalar(select(Organization).limit(1)):
            return
        log.info("seeding demo dataset")
        now = datetime.now(timezone.utc)

        org = Organization(name="Safar Logistics", city="Bengaluru")
        db.add(org)
        db.flush()

        # ---------------- users ----------------
        def user(email: str, name: str, role: str, phone: str = "", org_id: int | None = None) -> User:
            u = User(
                email=email,
                password_hash=hash_password(DEMO_PASSWORD),
                full_name=name,
                role=role,
                phone=phone,
                org_id=org_id,
            )
            db.add(u)
            db.flush()
            return u

        owner = user("owner@safarsync.in", "Meera Rao", "fleet_owner", "+91 98450 11001", org.id)
        user("admin@safarsync.in", "Platform Admin", "admin", "+91 98450 11000")

        driver_specs = [
            ("ravi@safarsync.in", "Ravi Kumar", "+91 98450 22001", "KA01 20190001234", 12, 4.8),
            ("suresh@safarsync.in", "Suresh Babu", "+91 98450 22002", "KA01 20180004567", 9, 4.6),
            ("imran@safarsync.in", "Imran Sheikh", "+91 98450 22003", "TN09 20200007890", 7, 4.7),
            ("deepak@safarsync.in", "Deepak Patil", "+91 98450 22004", "KA05 20170002345", 15, 4.4),
            ("anand@safarsync.in", "Anand Gowda", "+91 98450 22005", "KA02 20210003456", 5, 4.5),
            ("vikram@safarsync.in", "Vikram Singh", "+91 98450 22006", "AP16 20160005678", 18, 4.3),
        ]

        # ---------------- vehicles ----------------
        vehicle_specs = [
            ("KA01 AB 1234", "Tata Prima 4028.K", 28.0, "on_trip"),
            ("KA01 CD 5678", "Ashok Leyland 3520", 35.0, "on_trip"),
            ("TN09 EF 9012", "BharatBenz 3123R", 31.0, "available"),
            ("KA05 GH 3456", "Tata Signa 4825.TK", 48.0, "available"),
            ("KA02 IJ 7890", "Eicher Pro 3015", 15.0, "maintenance"),
            ("AP16 KL 2345", "Tata LPT 3118", 25.0, "available"),
        ]

        vehicles: list[Vehicle] = []
        for reg, model, cap, status in vehicle_specs:
            v = Vehicle(
                org_id=org.id,
                reg_no=reg,
                make_model=model,
                capacity_tons=cap,
                height_m=3.9,
                width_m=2.5,
                length_m=12.0,
                axles=4 if cap > 20 else 2,
                odometer_km=185000 + len(vehicles) * 24000,
                status=status,
                last_lat=BLR[0] + len(vehicles) * 0.05,
                last_lng=BLR[1] + len(vehicles) * 0.12,
                last_ping=now - timedelta(minutes=4 + len(vehicles)),
            )
            db.add(v)
            db.flush()
            vehicles.append(v)

        # ---------------- drivers ----------------
        drivers: list[Driver] = []
        for idx, (email, name, phone, lic, exp, rating) in enumerate(driver_specs):
            u = user(email, name, "driver", phone, org.id)
            d = Driver(
                user_id=u.id,
                org_id=org.id,
                name=name,
                phone=phone,
                address=f"{'Bengaluru' if idx % 2 == 0 else 'Chennai'}, India",
                license_no=lic,
                license_expiry=f"2027-0{(idx % 9) + 1}-15",
                experience_years=exp,
                emergency_contact="+91 98450 9900" + str(idx),
                rating=rating,
                on_time_pct=88 + idx * 1.5,
                completion_pct=94 + idx * 0.8,
                trips_completed=120 + idx * 37,
                assigned_vehicle_id=vehicles[idx].id if idx < len(vehicles) else None,
            )
            db.add(d)
            db.flush()
            drivers.append(d)

        # ---------------- documents ----------------
        doc_types = ["RC", "Insurance", "Fitness", "PUC", "Permit"]
        for idx, v in enumerate(vehicles):
            for j, doc_type in enumerate(doc_types):
                expiry = now + timedelta(days=(idx * 40 + j * 55) - 20)
                status = "expired" if expiry < now else ("expiring" if (expiry - now).days < 45 else "valid")
                db.add(
                    VehicleDocument(
                        vehicle_id=v.id,
                        doc_type=doc_type,
                        number=f"{doc_type[:3].upper()}-{v.reg_no[-4:]}-{j}",
                        expiry_date=expiry.strftime("%Y-%m-%d"),
                        status=status,
                        file_url=f"/docs/{v.reg_no.replace(' ', '_')}_{doc_type}.pdf",
                    )
                )

        # ---------------- trips ----------------
        trip1 = Trip(
            org_id=org.id,
            driver_id=drivers[0].id,
            vehicle_id=vehicles[0].id,
            origin_name="Bengaluru",
            origin_lat=BLR[0],
            origin_lng=BLR[1],
            dest_name="Chennai",
            dest_lat=MAA[0],
            dest_lng=MAA[1],
            cargo="Auto components · 24 t",
            status="active",
            planned_km=346,
            progress_pct=42.0,
            est_fuel_l=91.0,
            revenue=48500.0,
            started_at=now - timedelta(hours=4, minutes=20),
            eta=(now + timedelta(hours=3, minutes=10)).isoformat(timespec="minutes"),
            delay_min=0,
            corridor_json=json.dumps(BLR_MAA),
        )
        trip2 = Trip(
            org_id=org.id,
            driver_id=drivers[1].id,
            vehicle_id=vehicles[1].id,
            origin_name="Chennai",
            origin_lat=MAA[0],
            origin_lng=MAA[1],
            dest_name="Bengaluru",
            dest_lat=BLR[0],
            dest_lng=BLR[1],
            cargo="Textiles · 30 t",
            status="active",
            planned_km=346,
            progress_pct=18.0,
            est_fuel_l=98.0,
            revenue=52200.0,
            started_at=now - timedelta(hours=1, minutes=40),
            eta=(now + timedelta(hours=5, minutes=30)).isoformat(timespec="minutes"),
            corridor_json=json.dumps(MAA_BLR),
        )
        trip3 = Trip(
            org_id=org.id,
            driver_id=drivers[2].id,
            vehicle_id=vehicles[2].id,
            origin_name="Bengaluru",
            origin_lat=BLR[0],
            origin_lng=BLR[1],
            dest_name="Hyderabad",
            dest_lat=HYD[0],
            dest_lng=HYD[1],
            cargo="FMCG · 18 t",
            status="completed",
            planned_km=575,
            progress_pct=100.0,
            est_fuel_l=152.0,
            revenue=61500.0,
            started_at=now - timedelta(days=2, hours=9),
            completed_at=now - timedelta(days=1, hours=23),
            corridor_json=json.dumps([[BLR[0], BLR[1]], [14.5, 77.9], [15.9, 78.0], [17.385, 78.4867]]),
        )
        db.add_all([trip1, trip2, trip3])
        db.flush()
        db.add(DeliveryProof(trip_id=trip3.id, received_by="Warehouse Supervisor", note="Delivered in full, 3 pallets scanned."))

        # ---------------- facilities ----------------
        facility_specs = [
            ("Sri Balaji Truck Parking", "parking", 13.070, 77.830, "Hoskote", "NH-75", "₹300/night", "+91 98450 33001"),
            ("Highway Plaza Parking", "parking", 13.140, 78.130, "Kolar", "NH-75", "₹250/night", "+91 98450 33002"),
            ("IndianOil Kolar Bypass", "fuel", 13.136, 78.140, "Kolar", "NH-75", "Diesel ₹92.10/L", "+91 98450 33003"),
            ("HP Petrol Pump Chittoor", "fuel", 13.205, 79.095, "Chittoor", "NH-69", "Diesel ₹93.40/L", "+91 98450 33004"),
            ("Annapoorna Dhaba", "restaurant", 13.100, 78.500, "Palamaner", "NH-75", "₹120 thali", "+91 98450 33005"),
            ("Chittoor Rest Stop", "rest", 13.210, 79.100, "Chittoor", "NH-69", "Free", ""),
            ("Shree Tyre Works", "repair", 12.990, 79.500, "Vellore", "NH-48", "Tyre + puncture", "+91 98450 33006"),
            ("Vellore Truck Care", "repair", 12.930, 79.135, "Vellore", "NH-48", "Mechanic on call", "+91 98450 33007"),
            ("Sri Kanchi Restaurant", "restaurant", 12.970, 79.700, "Kanchipuram", "NH-48", "₹95 meals", "+91 98450 33008"),
            ("Chennai Outer Ring Parking", "parking", 13.040, 80.150, "Chennai", "ORR", "₹200/night", "+91 98450 33009"),
            ("Bharat Petroleum Sriperumbudur", "fuel", 12.960, 79.970, "Sriperumbudur", "NH-48", "Diesel ₹94.05/L", "+91 98450 33010"),
            ("Highway Rescue Towing", "towing", 13.110, 78.900, "Mulbagal", "NH-75", "₹1,800 base", "+91 98450 33011"),
            ("Nilgiri Water Rest Point", "rest", 13.000, 78.300, "Mulbagal", "NH-75", "Free", ""),
            ("Andhra Mess", "restaurant", 13.190, 79.050, "Chittoor", "NH-69", "₹110 thali", "+91 98450 33012"),
        ]
        facilities: list[Facility] = []
        for name, ftype, lat, lng, city, highway, price, phone in facility_specs:
            f = Facility(
                name=name,
                ftype=ftype,
                lat=lat,
                lng=lng,
                city=city,
                highway=highway,
                price_info=price,
                phone=phone,
                hours="24x7" if ftype in {"fuel", "parking", "towing"} else "06:00–23:00",
                truck_friendly=True,
                verified=ftype in {"fuel", "parking"},
                quality_score=round(3.6 + (len(facilities) % 5) * 0.25, 2),
                reviews_count=8 + len(facilities) * 3,
                last_update=now - timedelta(minutes=12 + len(facilities) * 7),
            )
            db.add(f)
            db.flush()
            facilities.append(f)

        for idx, f in enumerate(facilities[:6]):
            db.add(
                ParkingUpdate(
                    facility_id=f.id,
                    available_spaces=[0, 4, 2, 0, 6, 1][idx],
                    status="FULL" if [0, 4, 2, 0, 6, 1][idx] == 0 else "OPEN",
                    reported_by=None,
                )
            )
            db.add(
                FacilityReview(
                    facility_id=f.id,
                    user_id=None,
                    rating=4 if idx % 3 else 5,
                    cleanliness=4,
                    safety=4 if idx % 2 else 5,
                    comment=["Clean bays, guarded.", "Fuel queue moves fast.", "Good food, clean toilets."][idx % 3],
                )
            )

        # ---------------- warehouses ----------------
        wh_specs = [
            ("Chennai Port Yard", "Chennai", 13.100, 80.290, 8, "+91 44 2500 1100"),
            ("Sriperumbudur DC", "Sriperumbudur", 12.965, 79.975, 6, "+91 44 2500 2200"),
            ("Hoskote Logistics Park", "Hoskote", 13.070, 77.795, 10, "+91 80 2500 3300"),
        ]
        for name, city, lat, lng, bays, contact in wh_specs:
            w = Warehouse(name=name, city=city, lat=lat, lng=lng, bays=bays, contact=contact)
            db.add(w)
            db.flush()
            db.add(
                WarehouseQueue(
                    warehouse_id=w.id,
                    queue_len=[11, 3, 5][wh_specs.index((name, city, lat, lng, bays, contact))],
                    avg_service_min=35.0,
                    waiting_min=[48.0, 17.5, 17.5][wh_specs.index((name, city, lat, lng, bays, contact))],
                )
            )

        # ---------------- money ----------------
        for idx, t in enumerate([trip1, trip2, trip3]):
            db.add(
                Expense(
                    org_id=org.id,
                    trip_id=t.id,
                    vehicle_id=t.vehicle_id,
                    category="fuel",
                    amount=8400.0 + idx * 1200,
                    note="Diesel top-up",
                    created_at=now - timedelta(days=idx * 3),
                )
            )
            db.add(
                Expense(
                    org_id=org.id,
                    trip_id=t.id,
                    vehicle_id=t.vehicle_id,
                    category="toll",
                    amount=2150.0 + idx * 250,
                    note="NH-75 / NH-48 tolls",
                    created_at=now - timedelta(days=idx * 3),
                )
            )
            db.add(
                FuelLog(
                    trip_id=t.id,
                    vehicle_id=t.vehicle_id,
                    driver_id=t.driver_id,
                    litres=110.0 + idx * 12,
                    price_per_litre=92.1 + idx * 0.6,
                    odometer_km=vehicles[idx].odometer_km,
                    station="IndianOil Kolar Bypass",
                    created_at=now - timedelta(days=idx * 3),
                )
            )

        for idx, d in enumerate(drivers):
            db.add(
                SalaryRecord(
                    driver_id=d.id,
                    period="2026-10",
                    base=32000.0 + idx * 1500,
                    deductions=1200.0,
                    net=30800.0 + idx * 1500,
                    status="paid",
                    paid_on="2026-11-01",
                )
            )

        db.add_all(
            [
                ReturnLoad(origin="Chennai", dest="Bengaluru", cargo_type="Ceramic tiles", weight_tons=22, offered_price=38000, pickup_date="2026-11-29", distance_km=346),
                ReturnLoad(origin="Chennai", dest="Bengaluru", cargo_type="Steel coils", weight_tons=41, offered_price=52000, pickup_date="2026-11-30", distance_km=346),
                ReturnLoad(origin="Chennai", dest="Hyderabad", cargo_type="Packaged food", weight_tons=14, offered_price=44000, pickup_date="2026-11-29", distance_km=630),
            ]
        )

        # ---------------- a little live history ----------------
        db.add(
            Alert(
                org_id=org.id,
                trip_id=trip1.id,
                driver_id=drivers[0].id,
                category="congestion",
                severity="medium",
                title="Heavy congestion",
                message="34 km ahead on your route (2.1 km from the corridor), single driver report.",
                lat=13.19,
                lng=79.05,
                event_id="seed-alert-1",
                distance_km=2.1,
                source="condense",
            )
        )
        db.add(
            RoadReport(
                event_id="seed-report-1",
                reporter_name="Suresh Babu",
                category="congestion",
                description="Slow-moving traffic near Chittoor toll",
                lat=13.19,
                lng=79.05,
                corridor="Bengaluru–Chennai",
                severity="medium",
                confirmations=2,
                verified=False,
            )
        )

        db.commit()
        log.info("seed complete: %s users, %s vehicles, %s trips", 9, len(vehicles), 3)
    except Exception:
        db.rollback()
        log.exception("seed failed")
    finally:
        db.close()
