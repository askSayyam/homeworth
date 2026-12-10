"""Stage 5 - Model accuracy and performance metrics.

Scores every candidate on the held-out 20% test set (never used for training
or model selection) with R², MAE and RMSE in dollars, checks how often the
80% prediction interval actually contains the true price, computes
permutation feature importance, and prepares the chart data the dashboard
draws (actual vs predicted, residuals, residual histogram). Results are
stored in the MongoDB `model_metrics` collection with the model version and
a timestamp, and mirrored to a JSON snapshot for the static Next.js pages.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

import numpy as np
from sklearn.inspection import permutation_importance
from sklearn.pipeline import Pipeline

from app.core.config import get_settings
from pipeline.common import FEATURES, MODEL_DIR, get_db, get_logger
from pipeline.features import FeatureSet, from_log_target, to_log_target
from pipeline.model import _dollar_metrics

log = get_logger("stage5.evaluate")
rng = np.random.default_rng(42)

FEATURE_LABELS = {
    "sqft_living": "Living area", "grade": "Build grade", "lat": "Latitude", "long": "Longitude",
    "zipcode": "Zipcode", "dist_downtown_km": "Distance to downtown", "view": "View rating",
    "waterfront": "Waterfront", "house_age": "House age", "bathrooms": "Bathrooms",
    "bedrooms": "Bedrooms", "condition": "Condition", "sqft_lot": "Lot size", "floors": "Floors",
    "sqft_basement": "Basement area", "years_since_update": "Years since update",
    "was_renovated": "Renovated", "sqft_per_bedroom": "Area per bedroom",
}


def evaluate(fs: FeatureSet, fitted: dict, train_summary: dict, context: dict) -> dict:
    """Run stage 5. `context` carries the earlier stage summaries."""
    best_name = train_summary["selected"]
    meta = train_summary["meta"]

    leaderboard = []
    for row in train_summary["cv"]:
        pred = from_log_target(fitted[row["algorithm"]].predict(fs.Xt_test))
        leaderboard.append({**row, **_dollar_metrics(fs.y_test, pred)})
    leaderboard.sort(key=lambda r: r["rmse"])

    y_pred = from_log_target(fitted[best_name].predict(fs.Xt_test))
    metrics = _dollar_metrics(fs.y_test, y_pred)
    metrics["mape"] = float(np.mean(np.abs(fs.y_test - y_pred) / fs.y_test))
    lo = from_log_target(train_summary["q_low"].predict(fs.Xt_test))
    hi = from_log_target(train_summary["q_high"].predict(fs.Xt_test))
    metrics["interval_coverage"] = float(np.mean((fs.y_test >= lo) & (fs.y_test <= hi)))
    metrics["interval_median_width"] = float(np.median(hi - lo))
    log.info(f"holdout  R2 {metrics['r2']:.4f}  MAE ${metrics['mae']:,.0f}  RMSE ${metrics['rmse']:,.0f}  "
             f"MAPE {metrics['mape']:.1%}  80% interval coverage {metrics['interval_coverage']:.1%}")

    residuals = fs.y_test - y_pred
    idx = rng.choice(len(fs.y_test), size=min(600, len(fs.y_test)), replace=False)
    scatter = [{"actual": round(float(fs.y_test[i])), "predicted": round(float(y_pred[i])),
                "residual": round(float(residuals[i]))} for i in idx]
    lo_clip, hi_clip = np.percentile(residuals, [1, 99])
    counts, edges = np.histogram(np.clip(residuals, lo_clip, hi_clip), bins=36)
    histogram = [{"from": round(float(edges[i])), "to": round(float(edges[i + 1])), "count": int(c)}
                 for i, c in enumerate(counts)]

    pipe = Pipeline([("pre", fs.preprocessor), ("model", fitted[best_name])])
    sample = rng.choice(len(fs.X_test), size=min(1500, len(fs.X_test)), replace=False)
    perm = permutation_importance(pipe, fs.X_test.iloc[sample], to_log_target(fs.y_test[sample]),
                                  n_repeats=5, random_state=42, scoring="neg_root_mean_squared_error")
    importance = sorted(
        [{"feature": f, "label": FEATURE_LABELS.get(f, f), "importance": float(m)}
         for f, m in zip(FEATURES, perm.importances_mean)],
        key=lambda r: r["importance"], reverse=True,
    )[:12]

    doc = {
        "version": meta["version"],
        "algorithm": best_name,
        "task": "regression",
        "created_at": datetime.now(timezone.utc),
        "metrics": metrics,
        "cv": next(r for r in train_summary["cv"] if r["algorithm"] == best_name),
        "leaderboard": leaderboard,
        "charts": {"scatter": scatter, "residual_histogram": histogram, "feature_importance": importance},
        "pipeline": context,
        "test_rows": int(len(fs.y_test)),
        "is_current": True,
    }

    # Record the measured coverage next to the model so the API reports the
    # interval's real reliability, not a nominal one.
    meta_path = MODEL_DIR / f"v{meta['version']}" / "meta.json"
    meta_file = json.loads(meta_path.read_text())
    meta_file.update({"interval_coverage": metrics["interval_coverage"], "r2": metrics["r2"],
                      "mae": metrics["mae"], "rmse": metrics["rmse"]})
    meta_path.write_text(json.dumps(meta_file, indent=2))

    db = get_db()
    if db is not None:
        db.model_metrics.update_many({}, {"$set": {"is_current": False}})
        db.model_metrics.insert_one(dict(doc))
        db.model_metrics.create_index([("version", -1)])
        log.info("stored metrics for model v%d in MongoDB model_metrics", meta["version"])

    snapshot_path = get_settings().snapshot_path
    if snapshot_path.parent.parent.exists():
        snapshot_path.parent.mkdir(parents=True, exist_ok=True)
        snap = {**doc, "created_at": doc["created_at"].isoformat()}
        snapshot_path.write_text(json.dumps(snap, indent=1))
        log.info("wrote metrics snapshot for the static site -> %s", snapshot_path.name)
    return doc
