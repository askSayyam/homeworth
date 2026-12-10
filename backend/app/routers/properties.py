"""Saved properties: full CRUD on the `saved_properties` collection, scoped to
the signed-in owner. Uses path parameters for the item id and query
parameters for search, sorting and paging."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Literal

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Query, Response, status

from app.db import get_db
from app.deps import CurrentUser
from app.errors import AppError, NotFound
from app.schemas import Page, PropertyCreate, PropertyOut, PropertyUpdate

router = APIRouter(prefix="/properties", tags=["properties"])

SORTS = {"recent": ("updated_at", -1), "value_high": ("estimate", -1), "value_low": ("estimate", 1), "name": ("label", 1)}


def _oid(value: str) -> ObjectId:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        raise NotFound("No saved property with that id.")


def _out(doc: dict) -> PropertyOut:
    return PropertyOut(id=str(doc["_id"]), **{k: doc.get(k) for k in
                       ("label", "notes", "features", "estimate", "low", "high", "created_at", "updated_at")})


@router.get("", response_model=Page)
async def list_properties(
    user: CurrentUser,
    q: Annotated[str | None, Query(max_length=80, description="Search in label and notes")] = None,
    sort: Annotated[Literal["recent", "value_high", "value_low", "name"], Query()] = "recent",
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    skip: Annotated[int, Query(ge=0)] = 0,
) -> Page:
    filt: dict = {"user_id": user["_id"]}
    if q:
        import re
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        filt["$or"] = [{"label": rx}, {"notes": rx}]
    field, direction = SORTS[sort]
    db = get_db()
    total = await db.saved_properties.count_documents(filt)
    cursor = db.saved_properties.find(filt).sort(field, direction).skip(skip).limit(limit)
    return Page(items=[_out(d) async for d in cursor], total=total, limit=limit, skip=skip)


@router.post("", response_model=PropertyOut, status_code=status.HTTP_201_CREATED)
async def create_property(body: PropertyCreate, user: CurrentUser) -> PropertyOut:
    now = datetime.now(timezone.utc)
    doc = {**body.model_dump(), "user_id": user["_id"], "created_at": now, "updated_at": now}
    res = await get_db().saved_properties.insert_one(doc)
    doc["_id"] = res.inserted_id
    return _out(doc)


@router.get("/{property_id}", response_model=PropertyOut)
async def get_property(property_id: str, user: CurrentUser) -> PropertyOut:
    doc = await get_db().saved_properties.find_one({"_id": _oid(property_id), "user_id": user["_id"]})
    if not doc:
        raise NotFound("No saved property with that id.")
    return _out(doc)


@router.put("/{property_id}", response_model=PropertyOut)
async def update_property(property_id: str, body: PropertyUpdate, user: CurrentUser) -> PropertyOut:
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        raise AppError("Nothing to update.", code="empty_update", status_code=400)
    changes["updated_at"] = datetime.now(timezone.utc)
    doc = await get_db().saved_properties.find_one_and_update(
        {"_id": _oid(property_id), "user_id": user["_id"]}, {"$set": changes}, return_document=True
    )
    if not doc:
        raise NotFound("No saved property with that id.")
    return _out(doc)


@router.delete("/{property_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_property(property_id: str, user: CurrentUser) -> Response:
    res = await get_db().saved_properties.delete_one({"_id": _oid(property_id), "user_id": user["_id"]})
    if res.deleted_count == 0:
        raise NotFound("No saved property with that id.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
