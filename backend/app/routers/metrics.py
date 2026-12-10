"""Model performance metrics. GET /metrics is protected (the dashboard
charts); /public/leaderboard and /public/zipcodes are deliberately public
because the documentation and leaderboard pages are public."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Path, Request

from app.db import get_db
from app.deps import CurrentUser
from app.errors import NotFound
from app.zip_areas import area_for

router = APIRouter(tags=["metrics"])


def _clean(doc: dict) -> dict:
    doc.pop("_id", None)
    return doc


@router.get("/metrics")
async def current_metrics(_: CurrentUser) -> dict:
    db = get_db()
    doc = await db.model_metrics.find_one({"is_current": True}) or await db.model_metrics.find_one(sort=[("version", -1)])
    if not doc:
        raise NotFound("No metrics yet. Run the pipeline first.")
    history = [_clean(d) async for d in db.model_metrics.find(
        {}, {"version": 1, "algorithm": 1, "metrics": 1, "created_at": 1}).sort("version", 1)]
    return {**_clean(doc), "history": history}


@router.get("/metrics/{version}")
async def metrics_for_version(version: Annotated[int, Path(ge=1)], _: CurrentUser) -> dict:
    doc = await get_db().model_metrics.find_one({"version": version})
    if not doc:
        raise NotFound(f"No metrics for model v{version}.")
    return _clean(doc)


@router.get("/public/leaderboard")
async def leaderboard() -> dict:
    """Every trained model version plus the candidates compared in the
    latest run, ranked by held-out RMSE. No user data."""
    db = get_db()
    runs = [_clean(d) async for d in db.model_metrics.find(
        {}, {"version": 1, "algorithm": 1, "metrics": 1, "cv": 1, "created_at": 1, "is_current": 1, "test_rows": 1}
    ).sort("metrics.rmse", 1)]
    current = await db.model_metrics.find_one({"is_current": True}, {"leaderboard": 1, "version": 1, "pipeline": 1})
    return {
        "runs": runs,
        "candidates": (current or {}).get("leaderboard", []),
        "current_version": (current or {}).get("version"),
        "pipeline": (current or {}).get("pipeline"),
    }


@router.get("/public/zipcodes")
async def zipcodes(request: Request) -> list[dict]:
    """Zipcode centroids and medians, used to place a stake from a zipcode."""
    b = getattr(request.app.state, "model", None)
    stats = b.zip_stats if b else {}
    return [{"zipcode": z, "area": area_for(z), **s} for z, s in sorted(stats.items())]
