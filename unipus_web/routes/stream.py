"""推送任务快照和增量事件，空闲时也能及时回收断开的订阅。"""

import asyncio

from anyio import create_task_group
from fastapi import WebSocket, WebSocketDisconnect

from ..core.manager import TaskManager


async def _send_events(socket: WebSocket, queue: asyncio.Queue) -> None:
    while True:
        await socket.send_json(await queue.get())


async def _wait_for_disconnect(socket: WebSocket) -> None:
    while (await socket.receive())["type"] != "websocket.disconnect":
        pass


async def stream_events(socket: WebSocket, manager: TaskManager) -> None:
    await socket.accept()
    bus = manager.bus
    bus.bind_loop(asyncio.get_running_loop())
    queue = bus.subscribe()
    try:
        await socket.send_json({"type": "snapshot", "data": manager.snapshots(), "seq": 0})
        async with create_task_group() as group:
            group.start_soon(_send_events, socket, queue)
            await _wait_for_disconnect(socket)
            group.cancel_scope.cancel()
    except* WebSocketDisconnect:
        pass
    finally:
        bus.unsubscribe(queue)
