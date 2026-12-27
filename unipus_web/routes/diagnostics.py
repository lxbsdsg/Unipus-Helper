"""工作台接口 · diagnostics。"""

from __future__ import annotations

import time

from fastapi import APIRouter, Response

from ..core.manager import TaskManager
from ..core.reporter import build_report
from ..network_log import redact_record


def diagnostics_router(manager: TaskManager) -> APIRouter:
    router = APIRouter(prefix="/api")
    log_store = manager.log_store
    network = manager.network

    @router.get("/logs")
    def get_logs(after: int = 0, limit: int = 1000, min_level: str | None = None):
        return log_store.query(after_seq=after, limit=limit, min_level=min_level)

    @router.get("/network")
    def get_network(after: int = 0, limit: int = 200):
        return [redact_record(record) for record in network.query(after, limit)]

    @router.post("/report")
    def report():
        data = build_report(manager)
        filename = f"unipus_report_{int(time.time() * 1000)}.zip"
        return Response(
            content=data,
            media_type="application/zip",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    return router
