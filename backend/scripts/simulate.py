"""Synthetic mobility event generator (DEMO DATA).

Simulates what a telematics box and a driver's phone would send: GPS pings that
walk a truck along the corridor, plus parking, closure and warehouse events that
travel the real pipeline (Kafka -> Condense transforms -> callback -> WebSocket).

Usage:
    python -m scripts.simulate --url http://127.0.0.1:8000 --events 20 --interval 2
"""
from __future__ import annotations

import argparse
import json
import math
import random
import time

import httpx

API = "http://127.0.0.1:8000"
EMAIL = "ravi@safarsync.in"
PASSWORD = "SafarDemo123"


def login(client: httpx.Client, base: str, email: str, password: str) -> str:
    res = client.post(f"{base}/api/auth/login", json={"email": email, "password": password})
    res.raise_for_status()
    return res.json()["access_token"]


def corridor_point(corridor: list[list[float]], fraction: float) -> tuple[float, float]:
    """Linear interpolation along the corridor by cumulative distance."""
    if fraction <= 0:
        return corridor[0][0], corridor[0][1]
    if fraction >= 1:
        return corridor[-1][0], corridor[-1][1]

    def hav(a, b):
        lat1, lon1, lat2, lon2 = map(math.radians, [a[0], a[1], b[0], b[1]])
        d = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
        return 2 * 6371.0 * math.asin(math.sqrt(min(1.0, d)))

    segs = [hav(a, b) for a, b in zip(corridor, corridor[1:])]
    total = sum(segs) or 1.0
    target = fraction * total
    travelled = 0.0
    for (a, b), seg in zip(zip(corridor, corridor[1:]), segs):
        if travelled + seg >= target:
            t = (target - travelled) / seg if seg else 0
            return a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
        travelled += seg
    return corridor[-1][0], corridor[-1][1]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default=API)
    parser.add_argument("--events", type=int, default=15)
    parser.add_argument("--interval", type=float, default=2.0)
    parser.add_argument("--scenario", action="store_true", help="fire the scripted alert scenario")
    args = parser.parse_args()
    base = args.url.rstrip("/")

    with httpx.Client(timeout=20) as client:
        token = login(client, base, EMAIL, PASSWORD)
        headers = {"Authorization": f"Bearer {token}"}

        trips = client.get(f"{base}/api/trips", headers=headers).json()
        active = next((t for t in trips if t["status"] == "active"), None)
        if not active:
            raise SystemExit("No active trip. Seed the database first.")
        corridor = active["corridor"]
        trip_id = active["id"]
        print(f"[sim] trip {trip_id}: {active['origin']} -> {active['destination']}")

        progress = active["progress_pct"] / 100
        step = 0.6 / max(1, args.events)

        for i in range(args.events):
            progress = min(0.99, progress + step)
            lat, lng = corridor_point(corridor, progress)
            payload = {
                "lat": round(lat + random.uniform(-0.002, 0.002), 5),
                "lng": round(lng + random.uniform(-0.002, 0.002), 5),
                "progress": round(progress, 4),
                "speed_kmph": random.randint(48, 72),
            }
            res = client.post(f"{base}/api/trips/{trip_id}/progress", json=payload, headers=headers)
            print(f"[gps] {progress*100:5.1f}%  {lat:.4f},{lng:.4f}  -> {res.status_code}")

            if args.scenario and i == 2:
                r = client.post(
                    f"{base}/api/parking/reports",
                    json={"facility_id": 2, "available_spaces": 0, "note": "Yard full"},
                    headers=headers,
                )
                print(f"[parking] full -> {r.status_code} {r.json().get('outputs', '')}")

            if args.scenario and i in (4, 5, 6):
                r = client.post(
                    f"{base}/api/road-reports",
                    json={
                        "category": "closure",
                        "lat": 13.205,
                        "lng": 79.095,
                        "description": "Lane closed near Chittoor bypass",
                        "severity": "medium",
                        "trip_id": trip_id,
                    },
                    headers=headers,
                )
                print(f"[closure] report {i} -> {r.status_code}")

            if args.scenario and i == 8:
                r = client.post(
                    f"{base}/api/warehouses/1/queue",
                    json={"queue_len": 11, "avg_service_min": 35, "trip_id": trip_id},
                    headers=headers,
                )
                print(f"[warehouse] queue -> {r.status_code} {r.json().get('waiting_min')} min")

            time.sleep(args.interval)

        print("[sim] done")


if __name__ == "__main__":
    main()
