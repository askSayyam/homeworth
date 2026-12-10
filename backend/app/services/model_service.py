"""Model bundle loaded ONCE at FastAPI startup (lifespan) and kept in
app.state. Requests reuse the in-memory preprocessor + model; nothing is read
from disk per request."""
from __future__ import annotations

import json
import threading
from dataclasses import dataclass, field
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from app.core.config import get_settings
from app.errors import ModelUnavailable
from app.schemas import HouseFeatures
from app.zip_areas import area_for
from pipeline.common import FEATURES, REFERENCE_YEAR, add_derived_features


@dataclass
class ModelBundle:
    version: int
    algorithm: str
    preprocessor: object
    model: object
    q_low: object
    q_high: object
    coverage: float
    zip_stats: dict[str, dict] = field(default_factory=dict)
    listings: pd.DataFrame | None = None

    # ---------- inference ----------
    def _frame(self, rows: list[dict]) -> pd.DataFrame:
        df = pd.DataFrame(rows)
        df = add_derived_features(df, reference_year=REFERENCE_YEAR)
        return df[FEATURES]

    def predict_many(self, rows: list[dict]) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        Xt = self.preprocessor.transform(self._frame(rows))
        price = np.exp(self.model.predict(Xt))
        low = np.exp(self.q_low.predict(Xt))
        high = np.exp(self.q_high.predict(Xt))
        # Quantile models are trained independently; keep the interval ordered
        # and always containing the point estimate.
        return price, np.minimum(low, price), np.maximum(high, price)

    def what_if(self, house: HouseFeatures) -> tuple[dict, list[dict]]:
        base = house.model_dump()
        variants: list[tuple[str, str, dict]] = []
        if base["sqft_living"] <= 9750:
            variants.append(("sqft", "+250 sqft of living area", {"sqft_living": base["sqft_living"] + 250}))
        if base["grade"] < 13:
            variants.append(("grade", "One build grade higher", {"grade": base["grade"] + 1}))
        if base["bathrooms"] <= 7:
            variants.append(("bath", "One more bathroom", {"bathrooms": base["bathrooms"] + 1}))
        if base["view"] < 4:
            variants.append(("view", "A better view (+1)", {"view": base["view"] + 1}))
        if not base["yr_renovated"] and base["yr_built"] <= 2000:
            variants.append(("reno", "Renovated in 2015", {"yr_renovated": 2015}))
        if base["condition"] < 5:
            variants.append(("cond", "Condition one step better", {"condition": base["condition"] + 1}))
        rows = [base] + [{**base, **change} for _, _, change in variants]
        price, low, high = self.predict_many(rows)
        drivers = [{"key": k, "label": label, "delta": float(price[i + 1] - price[0])}
                   for i, (k, label, _) in enumerate(variants)]
        drivers.sort(key=lambda d: abs(d["delta"]), reverse=True)
        return {"price": float(price[0]), "low": float(low[0]), "high": float(high[0])}, drivers

    def zip_context(self, zipcode: str) -> dict:
        s = self.zip_stats.get(zipcode, {})
        return {"zip_median_price": s.get("median_price"), "zip_median_ppsf": s.get("median_ppsf"),
                "area": area_for(zipcode)}


_lock = threading.Lock()


def _current_version(model_dir: Path) -> int:
    pointer = model_dir / "current.json"
    if not pointer.exists():
        raise ModelUnavailable("No trained model yet. Run `python -m pipeline.run` first.")
    return int(json.loads(pointer.read_text())["version"])


def _zip_stats(listings: pd.DataFrame) -> dict[str, dict]:
    listings = listings.assign(ppsf=listings["price"] / listings["sqft_living"])
    g = listings.groupby("zipcode")
    stats = pd.DataFrame({
        "median_price": g["price"].median(), "median_ppsf": g["ppsf"].median(),
        "count": g["price"].size(), "lat": g["lat"].mean(), "long": g["long"].mean(),
        "median_sqft": g["sqft_living"].median(),
    })
    return {z: {k: (float(v) if k != "count" else int(v)) for k, v in row.items()} for z, row in stats.iterrows()}


def load_bundle(version: int | None = None) -> ModelBundle:
    s = get_settings()
    with _lock:
        v = version or _current_version(s.model_dir)
        d = s.model_dir / f"v{v}"
        meta = json.loads((d / "meta.json").read_text())
        listings_path = s.data_dir / "processed" / "clean.csv"
        listings = pd.read_csv(listings_path, dtype={"zipcode": str}, parse_dates=["date"]) if listings_path.exists() else None
        return ModelBundle(
            version=v,
            algorithm=meta["algorithm"],
            preprocessor=joblib.load(d / "preprocessor.joblib"),
            model=joblib.load(d / "model.joblib"),
            q_low=joblib.load(d / "q10.joblib"),
            q_high=joblib.load(d / "q90.joblib"),
            coverage=float(meta.get("interval_coverage", 0.8)),
            zip_stats=_zip_stats(listings) if listings is not None else {},
            listings=listings,
        )
