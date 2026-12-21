import asyncio
from fastapi import WebSocket


class WorkshopConnectionManager:
    """Only invalidate a scoped job list. Details require a fresh authorized read."""

    def __init__(self):
        self.active: dict[WebSocket, tuple[str, frozenset[str], int]] = {}

    async def broadcast(self, organization: str, branch: str):
        import time
        for ws, (org, branches, expiry) in list(self.active.items()):
            if org != organization or branch not in branches or expiry <= time.time():
                continue
            try:
                await asyncio.wait_for(ws.send_json({"event": "jobs.changed"}), 2)
            except Exception:
                self.active.pop(ws, None)


workshop_ws = WorkshopConnectionManager()
