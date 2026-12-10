"""Comparable sales: nearest homes in space (MongoDB $geoNear on the
2dsphere index of `listings`), re-ranked by how similar they are in size,
rooms, build grade and age."""
from __future__ import annotations

import numpy as np
import pandas as pd

from app.db import get_db
from pipeline.common import haversine_km

WEIGHTS = {"sqft_living": 1.6, "grade": 1.2, "bedrooms": 0.6, "bathrooms": 0.6, "yr_built": 0.5}
SCALES = {"sqft_living": 600.0, "grade": 1.0, "bedrooms": 1.0, "bathrooms": 0.75, "yr_built": 15.0}


def _rank(cands: list[dict], subject: dict, limit: int) -> list[dict]:
    scored = []
    for c in cands:
        dist = sum(WEIGHTS[k] * abs(float(c[k]) - float(subject[k])) / SCALES[k] for k in WEIGHTS)
        dist += 0.8 * c["distance_km"]
        c["similarity"] = round(float(np.exp(-dist / 4)), 3)
        scored.append(c)
    scored.sort(key=lambda c: c["similarity"], reverse=True)
    return scored[:limit]


def _shape(doc: dict) -> dict:
    return {
        "id": int(doc["id"]), "price": float(doc["price"]), "sold_on": doc["date"],
        "bedrooms": int(doc["bedrooms"]), "bathrooms": float(doc["bathrooms"]),
        "sqft_living": int(doc["sqft_living"]), "grade": int(doc["grade"]), "yr_built": int(doc["yr_built"]),
        "zipcode": str(doc["zipcode"]), "lat": float(doc["lat"]), "long": float(doc["long"]),
        "distance_km": round(float(doc["distance_km"]), 2),
    }


async def find_comparables(subject: dict, limit: int = 6, radius_km: float = 3.0) -> list[dict]:
    pipeline = [
        {"$geoNear": {
            "near": {"type": "Point", "coordinates": [subject["long"], subject["lat"]]},
            "distanceField": "distance_m", "maxDistance": radius_km * 1000, "spherical": True,
        }},
        {"$limit": 250},
        {"$project": {"_id": 0, "location": 0}},
    ]
    cands = []
    async for doc in await get_db().listings.aggregate(pipeline):
        doc["distance_km"] = doc.pop("distance_m") / 1000
        cands.append(_shape(doc))
    return _rank(cands, subject, limit)


def find_comparables_offline(listings: pd.DataFrame, subject: dict, limit: int = 6, radius_km: float = 3.0) -> list[dict]:
    """Same ranking, computed in memory, used if MongoDB is unreachable."""
    d = haversine_km(listings["lat"].to_numpy(), listings["long"].to_numpy(), subject["lat"], subject["long"])
    near = listings.assign(distance_km=d)
    near = near[near["distance_km"] <= radius_km].nsmallest(250, "distance_km")
    return _rank([_shape(r) for r in near.to_dict(orient="records")], subject, limit)
