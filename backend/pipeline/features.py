"""Stage 3 - Feature engineering.

Adds custom engineered columns (house age, renovation flag, years since last
update, haversine distance to downtown Seattle, living area per bedroom),
splits the data 80/20, and fits three transformations ON THE TRAINING SPLIT
ONLY:

  1. StandardScaler on the numeric columns,
  2. log1p + StandardScaler on the skewed lot size,
  3. One-Hot Encoding of the zipcode.

The target is modelled as log(price). The fitted ColumnTransformer is saved
with joblib so /predict applies exactly the same transformations.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import FunctionTransformer, OneHotEncoder, StandardScaler

from pipeline.common import (CATEGORICAL, FEATURES, NUMERIC, SKEWED, TARGET, add_derived_features,
                             get_logger)

log = get_logger("stage3.features")

TEST_SIZE = 0.2
RANDOM_STATE = 42


@dataclass
class FeatureSet:
    X_train: pd.DataFrame
    X_test: pd.DataFrame
    y_train: np.ndarray  # dollars
    y_test: np.ndarray   # dollars
    preprocessor: ColumnTransformer
    Xt_train: np.ndarray
    Xt_test: np.ndarray
    feature_names: list[str]


def build_preprocessor() -> ColumnTransformer:
    return ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), NUMERIC),
            ("skew", Pipeline([
                ("log", FunctionTransformer(np.log1p, feature_names_out="one-to-one")),
                ("scale", StandardScaler()),
            ]), SKEWED),
            ("zip", OneHotEncoder(handle_unknown="ignore", sparse_output=False), CATEGORICAL),
        ],
        remainder="drop",
        verbose_feature_names_out=False,
    )


def to_log_target(y: np.ndarray) -> np.ndarray:
    return np.log(y)


def from_log_target(y_log: np.ndarray) -> np.ndarray:
    return np.exp(y_log)


def engineer(clean_df: pd.DataFrame, out_dir: Path) -> tuple[FeatureSet, dict]:
    """Run stage 3. Saves the fitted preprocessor into out_dir."""
    sale_year = pd.to_datetime(clean_df["date"]).dt.year
    df = add_derived_features(clean_df, reference_year=sale_year)
    X = df[FEATURES]
    y = df[TARGET].to_numpy(dtype=float)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=TEST_SIZE, random_state=RANDOM_STATE
    )
    pre = build_preprocessor()
    Xt_train = pre.fit_transform(X_train)   # fit on training data only
    Xt_test = pre.transform(X_test)
    names = list(pre.get_feature_names_out())

    out_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(pre, out_dir / "preprocessor.joblib")

    summary = {
        "engineered": ["house_age", "was_renovated", "years_since_update", "dist_downtown_km", "sqft_per_bedroom"],
        "transformations": ["StandardScaler(numeric)", "log1p+StandardScaler(sqft_lot)", "OneHotEncoder(zipcode)", "log(price) target"],
        "input_features": len(FEATURES),
        "model_features": len(names),
        "zipcodes": int(X["zipcode"].nunique()),
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
    }
    log.info("engineered 5 features; %d input -> %d model features (%d zipcodes one-hot)",
             summary["input_features"], summary["model_features"], summary["zipcodes"])
    log.info("split 80/20: train %d, test %d; preprocessor saved", summary["train_rows"], summary["test_rows"])
    return FeatureSet(X_train, X_test, y_train, y_test, pre, Xt_train, Xt_test, names), summary
