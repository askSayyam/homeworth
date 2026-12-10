"""Runs the five pipeline stages in order: gather -> clean -> features ->
model -> evaluate. Used from the command line (`python -m pipeline.run`) and
by the admin-only POST /admin/retrain endpoint, which passes a progress
callback so the dashboard can show each stage as it completes."""
from __future__ import annotations

import json
import time
from collections.abc import Callable

import pandas as pd

from app.core.config import get_settings
from pipeline.clean import clean
from pipeline.common import MODEL_DIR, get_logger
from pipeline.evaluate import evaluate
from pipeline.features import engineer
from pipeline.gather import gather
from pipeline.model import next_model_version, train

log = get_logger("pipeline")

STAGES = ["gather", "clean", "features", "model", "evaluate"]
Progress = Callable[[str, str, dict | None], None]


def _export_price_points(clean_df: pd.DataFrame, n: int = 5000) -> None:
    """Small public sample (lon, lat, $/sqft) for the landing-page map."""
    out = get_settings().snapshot_path.parent.parent.parent / "public" / "data" / "kc-price-points.json"
    if not out.parent.parent.exists():
        return
    out.parent.mkdir(parents=True, exist_ok=True)
    sample = clean_df.sample(n=min(n, len(clean_df)), random_state=7)
    pts = [[round(r.long, 5), round(r.lat, 5), round(r.price / r.sqft_living)] for r in sample.itertuples()]
    out.write_text(json.dumps(pts, separators=(",", ":")))

    # zipcode medians: same shape the Express gateway serves, used as the
    # static fallback when the gateway is not running at build time
    from app.zip_areas import area_for
    df = clean_df.assign(ppsf=clean_df["price"] / clean_df["sqft_living"])
    g = df.groupby("zipcode")
    by_zip = [{"zipcode": z, "area": area_for(z), "sales": int(len(rows)), "median_price": float(rows["price"].median()),
               "median_ppsf": float(rows["ppsf"].median()), "median_sqft": float(rows["sqft_living"].median()),
               "lat": float(rows["lat"].mean()), "long": float(rows["long"].mean())} for z, rows in g]
    by_zip.sort(key=lambda r: -r["median_price"])
    market = {"sales": int(len(df)), "median_price": float(df["price"].median()), "median_ppsf": float(df["ppsf"].median()),
              "zipcodes": len(by_zip), "first_sale": str(df["date"].min())[:10], "last_sale": str(df["date"].max())[:10],
              "by_zip": by_zip}
    (get_settings().snapshot_path.parent / "market.snapshot.json").write_text(json.dumps(market, indent=1))


def run(progress: Progress | None = None) -> dict:
    notify = progress or (lambda stage, status, info=None: None)
    started = time.perf_counter()

    notify("gather", "running", None)
    raw, gather_summary = gather()
    notify("gather", "done", gather_summary)

    notify("clean", "running", None)
    clean_df, clean_summary = clean(raw)
    _export_price_points(clean_df)
    notify("clean", "done", clean_summary)

    version = next_model_version()
    out_dir = MODEL_DIR / f"v{version}"

    notify("features", "running", None)
    fs, feature_summary = engineer(clean_df, out_dir)
    notify("features", "done", feature_summary)

    notify("model", "running", None)
    fitted, train_summary = train(fs, out_dir, gather_summary["dataset_version"])
    notify("model", "done", {"selected": train_summary["selected"], "cv": train_summary["cv"]})

    notify("evaluate", "running", None)
    context = {"gather": gather_summary, "clean": clean_summary, "features": feature_summary}
    doc = evaluate(fs, fitted, train_summary, context)
    notify("evaluate", "done", {"version": doc["version"], **doc["metrics"]})

    log.info("pipeline finished in %.1fs -> model v%d (%s)", time.perf_counter() - started, doc["version"], doc["algorithm"])
    return {"version": doc["version"], "algorithm": doc["algorithm"], "metrics": doc["metrics"]}


if __name__ == "__main__":
    run()
