from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import auth, catalog, driver, events, fleet, pipeline, ws
from app.core.config import settings
from app.core.db import init_db
from app.services.seed import seed_all

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s :: %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    if settings.seed_on_start:
        seed_all()
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.version,
    description=(
        "SAFAR SYNC — real-time truck mobility platform. Events are published to "
        "Kafka, processed by Condense custom transforms, and delivered back here "
        "for live dashboards."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(fleet.router)
app.include_router(driver.router)
app.include_router(catalog.router)
app.include_router(events.router)
app.include_router(pipeline.router)
app.include_router(ws.router)


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "app": settings.app_name,
        "version": settings.version,
        "pipeline_mode": "condense" if settings.use_kafka else "local",
        "team_prefix": settings.team_prefix,
    }
