"""Shared helpers for the five pipeline stages: paths, logging, Mongo access,
and the feature list that both training and inference agree on."""
from __future__ import annotations

import logging
import math
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from pymongo import MongoClient
from pymongo.database import Database

from app.core.config import get_settings

settings = get_settings()

RAW_DIR: Path = settings.data_dir / "raw"
PROCESSED_DIR: Path = settings.data_dir / "processed"
MODEL_DIR: Path = settings.model_dir

KAGGLE_DATASET = "harlfoxem/housesalesprediction"
KAGGLE_FILE = "kc_house_data.csv"

# Seattle city centre (Pike Place / downtown core): distance to it is a
# strong, interpretable location feature.
DOWNTOWN_LAT, DOWNTOWN_LON = 47.6062, -122.3321
# The dataset covers sales from May 2014 to May 2015; ages are measured
# against the sale year so inference uses the same reference.
REFERENCE_YEAR = 2015

TARGET = "price"
CATEGORICAL = ["zipcode"]
SKEWED = ["sqft_lot"]  # log-transformed before scaling
NUMERIC = [
    "bedrooms",
    "bathrooms",
    "sqft_living",
    "floors",
    "waterfront",
    "view",
    "condition",
    "grade",
    "sqft_basement",
    "lat",
    "long",
    "house_age",
    "was_renovated",
    "years_since_update",
    "dist_downtown_km",
    "sqft_per_bedroom",
]
FEATURES = NUMERIC + SKEWED + CATEGORICAL


def get_logger(name: str) -> logging.Logger:
    logger = logging.getLogger(name)
    if not logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(logging.Formatter("%(asctime)s  %(name)-18s %(message)s", "%H:%M:%S"))
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)
        logger.propagate = False
    return logger


def get_db() -> Database | None:
    """Synchronous Mongo handle for batch pipeline work. Returns None when
    Mongo is unreachable so the pipeline can still run from files."""
    try:
        client: MongoClient = MongoClient(settings.mongo_uri, serverSelectionTimeoutMS=2500)
        client.admin.command("ping")
        return client[settings.mongo_db]
    except Exception as exc:  # pragma: no cover - depends on environment
        get_logger("pipeline").warning("MongoDB unreachable (%s); continuing with files only", type(exc).__name__)
        return None


def haversine_km(lat: np.ndarray | float, lon: np.ndarray | float, lat0: float, lon0: float):
    r = 6371.0
    p1, p2 = np.radians(lat), math.radians(lat0)
    dphi = np.radians(np.asarray(lat) - lat0)
    dlmb = np.radians(np.asarray(lon) - lon0)
    a = np.sin(dphi / 2) ** 2 + np.cos(p1) * math.cos(p2) * np.sin(dlmb / 2) ** 2
    return 2 * r * np.arcsin(np.sqrt(a))


def add_derived_features(df: pd.DataFrame, reference_year: int | pd.Series = REFERENCE_YEAR) -> pd.DataFrame:
    """Custom engineered columns. Used by training AND by the /predict
    endpoint so both sides compute features identically."""
    out = df.copy()
    out["zipcode"] = out["zipcode"].astype(str)
    out["house_age"] = (reference_year - out["yr_built"]).clip(lower=0)
    out["was_renovated"] = (out["yr_renovated"] > 0).astype(int)
    last_update = out["yr_renovated"].where(out["yr_renovated"] > 0, out["yr_built"])
    out["years_since_update"] = (reference_year - last_update).clip(lower=0)
    out["dist_downtown_km"] = haversine_km(out["lat"].to_numpy(), out["long"].to_numpy(), DOWNTOWN_LAT, DOWNTOWN_LON)
    out["sqft_per_bedroom"] = out["sqft_living"] / out["bedrooms"].clip(lower=1)
    return out
