from __future__ import annotations

import asyncio

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from app.core.db import SessionLocal
from app.core.security import decode_token
from app.models.models import Driver
from app.services.ws_hub import Client, hub

router = APIRouter(tags=["realtime"])


@router.websocket("/ws")
async def websocket_endpoint(ws: WebSocket, token: str = Query(default="")):
    try:
        payload = decode_token(token)
    except Exception:
        await ws.close(code=4401)
        return

    db = SessionLocal()
    try:
        driver_id = None
        if payload.get("role") == "driver":
            driver = db.scalar(select(Driver).where(Driver.user_id == int(payload["sub"])))
            driver_id = driver.id if driver else None
    finally:
        db.close()

    client = Client(
        ws=ws,
        user_id=int(payload["sub"]),
        role=payload.get("role", "driver"),
        org_id=payload.get("org_id"),
        driver_id=driver_id,
    )
    await hub.connect(client)
    await hub.send_to(client, {"type": "hello", "role": client.role, "connections": hub.count})

    try:
        while True:
            try:
                msg = await asyncio.wait_for(ws.receive_text(), timeout=30)
                if msg == "ping":
                    await hub.send_to(client, {"type": "pong"})
            except asyncio.TimeoutError:
                await hub.send_to(client, {"type": "pong"})  # keepalive
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        await hub.disconnect(client)
