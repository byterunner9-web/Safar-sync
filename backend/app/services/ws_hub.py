"""Live update fan-out.

Alerts are scoped, not global: a driver gets their own trip's alerts, a fleet
owner gets their organisation's, an admin gets the pipeline monitor stream.
That mirrors the routing the Condense transform performs.
"""
from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass, field
from typing import Any

from fastapi import WebSocket


@dataclass
class Client:
    ws: WebSocket
    user_id: int
    role: str
    org_id: int | None
    driver_id: int | None
    queue: asyncio.Queue = field(default_factory=asyncio.Queue)


class Hub:
    def __init__(self) -> None:
        self._clients: list[Client] = []
        self._lock = asyncio.Lock()

    async def connect(self, client: Client) -> None:
        await client.ws.accept()
        async with self._lock:
            self._clients.append(client)

    async def disconnect(self, client: Client) -> None:
        async with self._lock:
            if client in self._clients:
                self._clients.remove(client)

    @property
    def count(self) -> int:
        return len(self._clients)

    async def send_to(self, client: Client, payload: dict[str, Any]) -> None:
        try:
            await client.ws.send_text(json.dumps(payload, default=str))
        except Exception:
            await self.disconnect(client)

    async def broadcast(self, payload: dict[str, Any]) -> None:
        for client in list(self._clients):
            await self.send_to(client, payload)

    async def broadcast_scoped(
        self,
        payload: dict[str, Any],
        *,
        org_id: int | None = None,
        driver_id: int | None = None,
        trip_id: int | None = None,
        admin: bool = True,
    ) -> int:
        """Send to every client that should see this event. Returns fan-out count."""
        sent = 0
        for client in list(self._clients):
            visible = False
            if client.role == "admin" and admin:
                visible = True
            elif client.role == "fleet_owner" and org_id is not None:
                visible = client.org_id == org_id
            elif client.role == "driver":
                visible = (driver_id is not None and client.driver_id == driver_id) or (
                    trip_id is not None and payload.get("scope_trip_id") == trip_id
                )
            if visible:
                await self.send_to(client, payload)
                sent += 1
        return sent


hub = Hub()
