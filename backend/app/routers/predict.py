"""Protected inference: POST /predict, prediction history and comparables."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Query, Request
from pymongo.errors import PyMongoError

from app.db import get_db
from app.deps import CurrentUser
from app.errors import ModelUnavailable
from app.schemas import Comparable, HouseFeatures, Page, PredictionLog, PredictResponse
from app.services.comps import find_comparables, find_comparables_offline
from app.services.model_service import ModelBundle, load_bundle

router = APIRouter(tags=["predict"])


def bundle(request: Request) -> ModelBundle:
    b: ModelBundle | None = getattr(request.app.state, "model", None)
    if b is None:  # serverless hosts may skip the lifespan event: load on first use
        try:
            b = request.app.state.model = load_bundle()
        except Exception:
            raise ModelUnavailable("The model is not loaded. An admin can retrain or reload it.")
    return b


def log_out(doc: dict) -> PredictionLog:
    return PredictionLog(id=str(doc["_id"]), user_id=str(doc["user_id"]), user_email=doc.get("user_email"),
                         input=doc["input"], price=doc["price"], low=doc["low"], high=doc["high"],
                         model_version=doc["model_version"], created_at=doc["created_at"])


@router.post("/predict", response_model=PredictResponse)
async def predict(house: HouseFeatures, request: Request, user: CurrentUser) -> PredictResponse:
    b = bundle(request)
    estimate, drivers = b.what_if(house)
    now = datetime.now(timezone.utc)
    log = {
        "user_id": user["_id"], "user_email": user["email"], "input": house.model_dump(),
        **estimate, "model_version": b.version, "created_at": now,
    }
    result = await get_db().predictions.insert_one(log)
    return PredictResponse(
        id=str(result.inserted_id), **estimate, confidence=round(b.coverage, 3),
        price_per_sqft=estimate["price"] / house.sqft_living, **b.zip_context(house.zipcode),
        drivers=drivers, model_version=b.version, algorithm=b.algorithm, created_at=now,
    )


@router.get("/predictions/me", response_model=Page)
async def my_predictions(
    user: CurrentUser,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    skip: Annotated[int, Query(ge=0)] = 0,
) -> Page:
    q = {"user_id": user["_id"]}
    db = get_db()
    total = await db.predictions.count_documents(q)
    cursor = db.predictions.find(q).sort("created_at", -1).skip(skip).limit(limit)
    return Page(items=[log_out(d) async for d in cursor], total=total, limit=limit, skip=skip)


@router.get("/comps", response_model=list[Comparable])
async def comparables(
    request: Request,
    _: CurrentUser,
    lat: Annotated[float, Query(ge=47.1, le=47.8)],
    long: Annotated[float, Query(ge=-122.6, le=-121.3)],
    sqft_living: Annotated[int, Query(ge=300, le=10000)],
    bedrooms: Annotated[int, Query(ge=0, le=10)] = 3,
    bathrooms: Annotated[float, Query(ge=0.5, le=8)] = 2,
    grade: Annotated[int, Query(ge=1, le=13)] = 7,
    yr_built: Annotated[int, Query(ge=1900, le=2015)] = 1975,
    limit: Annotated[int, Query(ge=1, le=12)] = 6,
) -> list[dict]:
    subject = {"lat": lat, "long": long, "sqft_living": sqft_living, "bedrooms": bedrooms,
               "bathrooms": bathrooms, "grade": grade, "yr_built": yr_built}
    try:
        return await find_comparables(subject, limit)
    except PyMongoError:
        b = bundle(request)
        if b.listings is None:
            raise
        return find_comparables_offline(b.listings, subject, limit)
