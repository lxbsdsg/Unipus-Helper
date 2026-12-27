"""FastAPI 应用：REST + WebSocket + 静态前端。"""

from __future__ import annotations

import logging
import re
import time
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, Request, WebSocket
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .api.client import UnipusClient
from .api.errors import ApiError, AuthError, NetworkError, UnipusError
from .config import VERSION
from .core.manager import TaskManager
from .credentials import CredentialStore
from .events import EventBus
from .logging_setup import LogStore, setup_logging
from .network_log import NetworkRecorder, redact_record
from .routes.credentials import credentials_router
from .routes.diagnostics import diagnostics_router
from .routes.stream import stream_events
from .routes.tasks import tasks_router

logger = logging.getLogger(__name__)
WEB_DIR = Path(__file__).parent / "web"

_ALLOWED_HOSTS = {"127.0.0.1", "localhost", "::1"}
_STATIC_ASSET_RE = re.compile(r'((?:src|href)=")(/static/[^"?]+)(?:\?[^"]*)?(")')


def _hostname(host_header: str | None) -> str:
    if not host_header:
        return ""
    try:
        return (urlsplit("//" + host_header).hostname or "").lower()
    except ValueError:
        return ""


class NoCacheStaticFiles(StaticFiles):
    """静态资源禁用强缓存，避免改动前端模块后仍需 Ctrl+F5。"""

    def file_response(self, *args, **kwargs):
        response = super().file_response(*args, **kwargs)
        response.headers["Cache-Control"] = "no-cache, must-revalidate"
        return response


def create_app(
    *,
    allow_multi_question: bool = True,
    testing: bool = False,
    proxy: str | None = None,
) -> FastAPI:
    app = FastAPI(title="Unipus Helper", version=VERSION)
    # 每次进程启动生成新的资源令牌，重启后浏览器必然拉取新的前端模块，
    # 不必手动 Ctrl+F5。
    asset_token = f"{VERSION}-{int(time.time())}"

    log_store = LogStore()
    bus = EventBus()
    network = NetworkRecorder()
    credentials = CredentialStore()

    log_store.set_listener(lambda record: bus.publish("log.append", record))
    # 必须脱敏后再推送：原始记录包含登录密码、JWT、Cookie
    network.set_listener(
        lambda record: bus.publish("network.append", redact_record(record))
    )

    def client_factory(task_id: str) -> UnipusClient:
        return UnipusClient(task_id, record=network.add, proxy=proxy)

    manager = TaskManager(
        bus=bus,
        log_store=log_store,
        network=network,
        credentials=credentials,
        allow_multi_question=allow_multi_question,
        client_factory=client_factory,
        proxy=proxy,
    )

    setup_logging(log_store)

    app.state.manager = manager
    app.state.log_store = log_store
    app.state.network = network
    app.state.credentials = credentials
    app.state.bus = bus

    def host_allowed(host: str | None) -> bool:
        name = _hostname(host)
        if testing and name == "testserver":
            return True
        return name in _ALLOWED_HOSTS

    @app.middleware("http")
    async def host_guard(request: Request, call_next):
        if not host_allowed(request.headers.get("host")):
            return JSONResponse(
                {"error": {"code": "bad_host", "message": "仅允许本机访问"}},
                status_code=400,
            )
        return await call_next(request)

    # ------------------------------------------------------------ 前端

    @app.get("/", include_in_schema=False)
    def index():
        html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        # 所有样式与脚本模块统一带上版本号，发版后浏览器会自动获取新文件。
        html = _STATIC_ASSET_RE.sub(
            lambda match: (
                f"{match.group(1)}{match.group(2)}?v={asset_token}{match.group(3)}"
            ),
            html,
        )
        return HTMLResponse(html, headers={"Cache-Control": "no-cache, must-revalidate"})

    app.mount("/static", NoCacheStaticFiles(directory=WEB_DIR), name="static")

    app.include_router(tasks_router(manager))
    app.include_router(credentials_router(manager))
    app.include_router(diagnostics_router(manager))

    @app.websocket("/ws")
    async def websocket_endpoint(websocket: WebSocket):
        if not host_allowed(websocket.headers.get("host")):
            await websocket.close(code=1008)
            return
        await stream_events(websocket, manager)

    # ------------------------------------------------------------ 异常

    @app.exception_handler(AuthError)
    async def auth_error(_request: Request, exc: AuthError):
        return JSONResponse(
            {"error": {"code": "auth_error", "message": str(exc)}}, status_code=400
        )

    @app.exception_handler(NetworkError)
    async def network_error(_request: Request, exc: NetworkError):
        return JSONResponse(
            {"error": {"code": "network_error", "message": str(exc)}}, status_code=502
        )

    @app.exception_handler(ApiError)
    async def api_error(_request: Request, exc: ApiError):
        return JSONResponse(
            {"error": {"code": "api_error", "message": exc.message}}, status_code=502
        )

    @app.exception_handler(UnipusError)
    async def unipus_error(_request: Request, exc: UnipusError):
        return JSONResponse(
            {"error": {"code": "unipus_error", "message": str(exc)}}, status_code=400
        )

    @app.exception_handler(Exception)
    async def unhandled(_request: Request, exc: Exception):
        logger.exception("Unhandled API error")
        return JSONResponse(
            {"error": {"code": "internal_error", "message": "服务器内部错误"}},
            status_code=500,
        )

    return app
