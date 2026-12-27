"""工作台接口 · credentials。"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel

from ..core.manager import TaskManager
from ..core.task import Status


class CredentialRequest(BaseModel):
    username: str
    password: str
    label: str = ""
    task_id: str | None = None


def credentials_router(manager: TaskManager) -> APIRouter:
    router = APIRouter(prefix="/api/credentials")
    credentials = manager.credentials

    @router.get("")
    def list_credentials():
        return credentials.list()

    @router.post("", status_code=201)
    def add_credential(payload: CredentialRequest):
        if not payload.username:
            raise HTTPException(422, "用户名不能为空")
        session = None
        if payload.task_id:
            task = manager.get(payload.task_id)
            if task is None:
                raise HTTPException(404, "任务不存在")
            if task.username != payload.username:
                raise HTTPException(400, "任务与要保存的账号不一致")
            if task.status is not Status.READY:
                raise HTTPException(409, "任务尚未登录成功")
            session = manager.export_login_session(payload.task_id, payload.username)
            if session is None:
                raise HTTPException(422, "当前任务没有可保存的登录状态")
        return credentials.add(
            payload.username,
            payload.password,
            payload.label,
            session=session,
        )

    @router.delete("/{cred_id}", status_code=204)
    def delete_credential(cred_id: str):
        if not credentials.delete(cred_id):
            raise HTTPException(404, "凭据不存在")
        return Response(status_code=204)

    return router
