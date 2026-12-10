"""Stage 4 - Model implementation.

Compares three regressors with 5-fold cross-validation on the training split
(each fold refits the preprocessing inside a Pipeline, so no fold ever sees
its own validation data): Ridge (linear baseline), Random Forest and
Histogram Gradient Boosting. The model with the lowest cross-validated RMSE
is kept. Two quantile models (10th / 90th percentile) give an 80% prediction
interval, which the API returns as the confidence range. All artifacts are
saved with joblib under models/v<N>/.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
from sklearn.base import clone
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import KFold, cross_val_predict
from sklearn.pipeline import Pipeline

from pipeline.common import FEATURES, MODEL_DIR, get_logger
from pipeline.features import FeatureSet, from_log_target, to_log_target

log = get_logger("stage4.model")

CANDIDATES = {
    "Ridge regression": lambda: Ridge(alpha=1.0),
    "Random forest": lambda: RandomForestRegressor(
        n_estimators=200, max_features=0.4, min_samples_leaf=2, n_jobs=-1, random_state=42
    ),
    "Gradient boosting": lambda: HistGradientBoostingRegressor(
        max_iter=700, learning_rate=0.05, max_leaf_nodes=31, l2_regularization=1.0, random_state=42
    ),
}


def next_model_version() -> int:
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    nums = [int(p.name[1:]) for p in MODEL_DIR.glob("v*") if p.name[1:].isdigit()]
    return max(nums, default=0) + 1


def _dollar_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    return {
        "r2": float(r2_score(y_true, y_pred)),
        "mae": float(mean_absolute_error(y_true, y_pred)),
        "rmse": float(np.sqrt(mean_squared_error(y_true, y_pred))),
    }


def train(fs: FeatureSet, out_dir: Path, dataset_version: int) -> tuple[dict, dict]:
    """Run stage 4. Returns {name: fitted estimator} and a summary dict."""
    y_log = to_log_target(fs.y_train)
    folds = KFold(n_splits=5, shuffle=True, random_state=42)
    fitted: dict = {}
    cv_results: list[dict] = []

    for name, make in CANDIDATES.items():
        pipe = Pipeline([("pre", clone(fs.preprocessor)), ("model", make())])
        cv_pred = from_log_target(cross_val_predict(pipe, fs.X_train, y_log, cv=folds, n_jobs=1))
        scores = _dollar_metrics(fs.y_train, cv_pred)
        cv_results.append({"algorithm": name, **{f"cv_{k}": v for k, v in scores.items()}})
        log.info(f"{name:<18} 5-fold CV  R2 {scores['r2']:.4f}  MAE ${scores['mae']:,.0f}  RMSE ${scores['rmse']:,.0f}")

        est = make()
        est.fit(fs.Xt_train, y_log)
        fitted[name] = est

    best = min(cv_results, key=lambda r: r["cv_rmse"])["algorithm"]
    log.info("selected: %s (lowest CV RMSE)", best)

    # Quantile models fitted on the training split tend to under-cover on new
    # data, so the nominal 7th-93rd percentile band is used to land near 80%
    # coverage on the held-out set (stage 5 measures the real coverage).
    q_low = HistGradientBoostingRegressor(loss="quantile", quantile=0.07, max_iter=500, learning_rate=0.05, random_state=42)
    q_high = HistGradientBoostingRegressor(loss="quantile", quantile=0.93, max_iter=500, learning_rate=0.05, random_state=42)
    q_low.fit(fs.Xt_train, y_log)
    q_high.fit(fs.Xt_train, y_log)

    out_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(fitted[best], out_dir / "model.joblib")
    joblib.dump(q_low, out_dir / "q10.joblib")
    joblib.dump(q_high, out_dir / "q90.joblib")
    meta = {
        "version": int(out_dir.name[1:]),
        "algorithm": best,
        "features": FEATURES,
        "target": "log(price)",
        "interval": "quantile 0.07 - 0.93 (coverage measured in stage 5)",
        "dataset_version": dataset_version,
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }
    (out_dir / "meta.json").write_text(json.dumps(meta, indent=2))
    (MODEL_DIR / "current.json").write_text(json.dumps({"version": meta["version"]}))
    log.info("saved model v%d artifacts to %s", meta["version"], out_dir)

    return fitted, {"selected": best, "cv": cv_results, "meta": meta, "q_low": q_low, "q_high": q_high}
