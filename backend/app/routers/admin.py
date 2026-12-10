"""Admin-only routes (role "admin", 403 otherwise): manage users, read every
user's prediction log, reload the model, and retrain it end to end."""
from __future__ import annotations

import os
import re
import threading
from datetime import datetime, timezone
from typing import Annotated, Literal

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, BackgroundTasks, FastAPI, Query, Request, Response, status

from app.db import get_db
from app.deps import AdminUser
from app.errors import AppError, Conflict, NotFound
from app.routers.auth import user_public
from app.routers.predict import log_out
from app.schemas import Page, RoleUpdate, UserPublic
from app.services.model_service import load_bundle
from pipeline.run import STAGES

router = APIRouter(prefix="/admin", tags=["admin"])
_retrain_lock = threading.Lock()


def _oid(value: str) -> ObjectId:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        raise NotFound("No user with that id.")


@router.get("/users", response_model=Page)
async def list_users(
    _: AdminUser,
    q: Annotated[str | None, Query(max_length=80)] = None,
    role: Annotated[Literal["user", "admin"] | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    skip: Annotated[int, Query(ge=0)] = 0,
) -> Page:
    filt: dict = {}
    if q:
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        filt["$or"] = [{"email": rx}, {"name": rx}]
    if role:
        filt["role"] = role
    db = get_db()
    total = await db.users.count_documents(filt)
    users = [u async for u in db.users.find(filt, {"password_hash": 0}).sort("created_at", -1).skip(skip).limit(limit)]
    counts = {c["_id"]: c["n"] async for c in await db.predictions.aggregate([
        {"$match": {"user_id": {"$in": [u["_id"] for u in users]}}},
        {"$group": {"_id": "$user_id", "n": {"$sum": 1}}},
    ])}
    items = [user_public({**u, "predictions": counts.get(u["_id"], 0)}) for u in users]
    return Page(items=items, total=total, limit=limit, skip=skip)


@router.put("/users/{user_id}/role", response_model=UserPublic)
async def set_role(user_id: str, body: RoleUpdate, admin: AdminUser) -> UserPublic:
    if _oid(user_id) == admin["_id"] and body.role != "admin":
        raise Conflict("You cannot remove your own admin role.", code="self_demotion")
    doc = await get_db().users.find_one_and_update(
        {"_id": _oid(user_id)}, {"$set": {"role": body.role}}, projection={"password_hash": 0}, return_document=True)
    if not doc:
        raise NotFound("No user with that id.")
    return user_public(doc)


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(user_id: str, admin: AdminUser) -> Response:
    oid = _oid(user_id)
    if oid == admin["_id"]:
        raise Conflict("You cannot delete your own account here.", code="self_delete")
    db = get_db()
    res = await db.users.delete_one({"_id": oid})
    if res.deleted_count == 0:
        raise NotFound("No user with that id.")
    await db.saved_properties.delete_many({"user_id": oid})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/predictions", response_model=Page)
async def all_predictions(
    _: AdminUser,
    email: Annotated[str | None, Query(max_length=120)] = None,
    zipcode: Annotated[str | None, Query(pattern=r"^98\d{3}$")] = None,
    min_price: Annotated[float | None, Query(ge=0)] = None,
    max_price: Annotated[float | None, Query(ge=0)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    skip: Annotated[int, Query(ge=0)] = 0,
) -> Page:
    filt: dict = {}
    if email:
        filt["user_email"] = {"$regex": re.escape(email.strip()), "$options": "i"}
    if zipcode:
        filt["input.zipcode"] = zipcode
    if min_price is not None or max_price is not None:
        filt["price"] = {k: v for k, v in (("$gte", min_price), ("$lte", max_price)) if v is not None}
    db = get_db()
    total = await db.predictions.count_documents(filt)
    cursor = db.predictions.find(filt).sort("created_at", -1).skip(skip).limit(limit)
    return Page(items=[log_out(d) async for d in cursor], total=total, limit=limit, skip=skip)


@router.post("/model/reload")
async def reload_model(request: Request, _: AdminUser) -> dict:
    request.app.state.model = load_bundle()
    b = request.app.state.model
    return {"version": b.version, "algorithm": b.algorithm}


def _run_retrain(app: FastAPI) -> None:
    from pipeline.run import run  # heavy import, only when retraining

    state = app.state.retrain

    def progress(stage: str, status_: str, info: dict | None) -> None:
        state["stages"][stage] = {"status": status_, "at": datetime.now(timezone.utc).isoformat()}
        if info:
            state["stages"][stage]["info"] = {k: v for k, v in info.items() if isinstance(v, (int, float, str))}

    try:
        result = run(progress)
        app.state.model = load_bundle(result["version"])
        state.update(status="done", result=result)
    except Exception as exc:  # report, never crash the API
        state.update(status="failed", error=str(exc)[:300])
    finally:
        state["finished_at"] = datetime.now(timezone.utc).isoformat()
        _retrain_lock.release()


@router.post("/model/retrain", status_code=status.HTTP_202_ACCEPTED)
async def retrain(request: Request, tasks: BackgroundTasks, _: AdminUser) -> dict:
    if os.environ.get("VERCEL"):
        raise AppError("Retraining needs a long-running host. Run `python -m pipeline.run` locally, then redeploy.",
                       code="retrain_unavailable", status_code=501)
    if not _retrain_lock.acquire(blocking=False):
        raise AppError("A retraining run is already in progress.", code="retrain_running", status_code=409)
    request.app.state.retrain = {
        "status": "running", "started_at": datetime.now(timezone.utc).isoformat(),
        "stages": {s: {"status": "pending"} for s in STAGES}, "result": None, "error": None,
    }
    tasks.add_task(_run_retrain, request.app)
    return request.app.state.retrain


@router.get("/model/retrain")
async def retrain_status(request: Request, _: AdminUser) -> dict:
    return getattr(request.app.state, "retrain", None) or {"status": "idle", "stages": {s: {"status": "pending"} for s in STAGES}}
