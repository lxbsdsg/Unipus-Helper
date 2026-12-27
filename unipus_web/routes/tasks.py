"""工作台接口 · tasks。"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel

from ..core.manager import TaskManager
from ..core.task import Status, UserOperation
from ..models import parse_duration_param, parse_score_param


class CreateTaskRequest(BaseModel):
    username: str | None = None
    password: str | None = None
    credential_id: str | None = None


class ChooseCourseRequest(BaseModel):
    course_id: int
    resource_id: int


class ChoosePracticeRequest(BaseModel):
    task_ids: list[str]


class StartDurationRequest(BaseModel):
    """进入刷时长模式；具体时长在选定计时内容时通过 duration/choose 提供。"""


class StartPracticeRequest(BaseModel):
    score: str | None = None

    def parsed_score(self) -> int | tuple[int, int] | None:
        if self.score and self.score.strip():
            try:
                return parse_score_param(self.score)
            except ValueError as exc:
                raise HTTPException(400, str(exc)) from exc
        return None


class StartCatalogRequest(StartPracticeRequest):
    """目录模式和必修模式共用正确率参数。"""


class ChooseDurationRequest(BaseModel):
    # 并行计时可一次选择多个内容；target_id 保留以兼容旧前端
    target_ids: list[str] | None = None
    target_id: str | None = None
    # 每个练习的时长："30"（固定秒）或 "10,30"（随机范围）
    duration: str | None = None


def tasks_router(manager: TaskManager) -> APIRouter:
    router = APIRouter(prefix="/api/tasks")

    @router.get("")
    def list_tasks():
        return manager.snapshots()

    @router.get("/{task_id}")
    def get_task(task_id: str):
        return require_task(task_id).snapshot()

    @router.post("", status_code=202)
    def create_task(payload: CreateTaskRequest):
        if not payload.credential_id and not payload.username:
            raise HTTPException(422, "需要 username 或 credential_id")
        try:
            return manager.create_task(
                payload.username,
                payload.password,
                credential_id=payload.credential_id,
            )
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    def require_task(task_id: str):
        task = manager.get(task_id)
        if task is None:
            raise HTTPException(404, "任务不存在")
        return task

    @router.post("/{task_id}/start")
    def start_task(task_id: str, payload: StartPracticeRequest | None = None):
        require_task(task_id)
        score_param = payload.parsed_score() if payload else None
        if not manager.start(task_id, score_param=score_param):
            raise HTTPException(409, "任务当前无法开始刷题")
        return {"ok": True}

    @router.post("/{task_id}/pause")
    def pause_task(task_id: str):
        require_task(task_id)
        return {"ok": manager.pause(task_id)}

    @router.post("/{task_id}/resume")
    def resume_task(task_id: str):
        require_task(task_id)
        return {"ok": manager.resume(task_id)}

    @router.post("/{task_id}/stop")
    def stop_task(task_id: str):
        require_task(task_id)
        return {"ok": manager.stop(task_id)}

    @router.post("/{task_id}/restart")
    def restart_task(task_id: str):
        require_task(task_id)
        return {"ok": manager.restart(task_id)}

    @router.delete("/{task_id}", status_code=204)
    def delete_task(task_id: str):
        if not manager.remove(task_id):
            raise HTTPException(404, "任务不存在")
        return Response(status_code=204)

    @router.get("/{task_id}/courses")
    def task_courses(task_id: str):
        task = require_task(task_id)
        if task.status is Status.INITIALIZING:
            raise HTTPException(409, "任务仍在登录中")
        return task.snapshot()["courses"]

    @router.post("/{task_id}/choose", status_code=204)
    def choose_course(task_id: str, payload: ChooseCourseRequest):
        require_task(task_id)
        try:
            manager.choose_course(task_id, payload.course_id, payload.resource_id)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        return Response(status_code=204)

    # 计时任务

    @router.post("/{task_id}/duration", status_code=202)
    def start_duration(task_id: str, payload: StartDurationRequest):
        require_task(task_id)
        if not manager.start_duration(task_id):
            raise HTTPException(409, "任务当前无法开始刷时长")
        return {"ok": True}

    @router.post("/{task_id}/duration/choose", status_code=204)
    def choose_duration(task_id: str, payload: ChooseDurationRequest):
        task = require_task(task_id)
        if (
            task.status is not Status.NEED_OPERATION
            or task.user_operation is not UserOperation.CHOOSE_DURATION
        ):
            raise HTTPException(409, "任务当前不在选择计时内容状态")
        raw_ids = payload.target_ids
        if raw_ids is None:
            raw_ids = [payload.target_id] if payload.target_id else []
        target_ids = [item.strip() for item in raw_ids if item and item.strip()]
        if not target_ids:
            raise HTTPException(400, "必须选择计时内容")
        duration_param = None
        if payload.duration is not None and payload.duration.strip():
            try:
                duration_param = parse_duration_param(payload.duration)
            except ValueError as exc:
                raise HTTPException(400, str(exc)) from exc
        try:
            manager.choose_duration(task_id, target_ids, duration_param)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        return Response(status_code=204)

    # 全目录刷题
    @router.post("/{task_id}/catalog", status_code=202)
    def start_catalog(
        task_id: str, payload: StartCatalogRequest | None = None
    ):
        require_task(task_id)
        score_param = payload.parsed_score() if payload else None
        if not manager.start_catalog(task_id, score_param=score_param):
            raise HTTPException(409, "任务当前无法开始全目录刷题")
        return {"ok": True}

    @router.get("/{task_id}/catalog")
    def get_catalog(task_id: str):
        task = require_task(task_id)
        if task.catalog is None:
            raise HTTPException(409, "题目目录尚未加载完成")
        return task.catalog

    @router.post("/{task_id}/catalog/choose", status_code=204)
    def choose_practice(task_id: str, payload: ChoosePracticeRequest):
        task = require_task(task_id)
        if (
            task.status is not Status.NEED_OPERATION
            or task.user_operation is not UserOperation.CHOOSE_PRACTICE
            or task.catalog is None
        ):
            raise HTTPException(409, "任务当前不在选择题目状态")
        task_ids = [item.strip() for item in payload.task_ids if item.strip()]
        if not task_ids:
            raise HTTPException(400, "至少选择一道题")
        manager.choose_practice(task_id, task_ids)
        return Response(status_code=204)

    return router
