"""Stage 2 - Data cleaning.

Normalises types and text, handles missing values, removes duplicate rows
and repeat sales, and removes outliers with the IQR rule. Logs a
before/after summary and writes the cleaned table to data/processed/ and to
the MongoDB `listings` collection (with a GeoJSON point + 2dsphere index,
which the comparables search uses).
"""
from __future__ import annotations

import json

import numpy as np
import pandas as pd
from pymongo import GEOSPHERE

from pipeline.common import PROCESSED_DIR, get_db, get_logger

log = get_logger("stage2.clean")

STRUCTURAL = ["bedrooms", "bathrooms", "sqft_living", "sqft_lot", "floors", "sqft_basement"]


def _normalise(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    out.columns = [c.strip().lower() for c in out.columns]
    out["zipcode"] = out["zipcode"].astype(str).str.strip().str.zfill(5)
    out["date"] = pd.to_datetime(out["date"])
    int_cols = ["id", "bedrooms", "sqft_living", "sqft_lot", "waterfront", "view", "condition",
                "grade", "sqft_above", "sqft_basement", "yr_built", "yr_renovated",
                "sqft_living15", "sqft_lot15"]
    for c in int_cols:
        out[c] = pd.to_numeric(out[c], errors="coerce").round().astype("Int64")
    for c in ["price", "bathrooms", "floors", "lat", "long"]:
        out[c] = pd.to_numeric(out[c], errors="coerce").astype(float)
    return out


def _handle_missing(df: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """Rows missing the target or the location cannot be used (we cannot
    impute a sale price or a position without inventing data), so they are
    removed. Missing structural values are imputed with the median of the
    same zipcode, since homes in one zipcode are built alike; the global
    median is the fallback."""
    nulls_before = int(df.isna().sum().sum())
    must_have = ["price", "lat", "long", "zipcode"]
    dropped = int(df[must_have].isna().any(axis=1).sum())
    out = df.dropna(subset=must_have).copy()
    imputed = 0
    for c in STRUCTURAL:
        missing = out[c].isna()
        if missing.any():
            imputed += int(missing.sum())
            by_zip = out.groupby("zipcode")[c].transform("median")
            out[c] = out[c].fillna(by_zip).fillna(out[c].median())
    return out, {"nulls_before": nulls_before, "rows_missing_key_fields": dropped, "values_imputed": imputed,
                 "nulls_after": int(out[STRUCTURAL + must_have].isna().sum().sum())}


def _iqr_mask(series: pd.Series, k: float = 1.5) -> pd.Series:
    q1, q3 = series.quantile([0.25, 0.75])
    iqr = q3 - q1
    return series.between(q1 - k * iqr, q3 + k * iqr)


def clean(raw: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """Run stage 2. Returns the cleaned DataFrame and a summary dict."""
    rows_in = len(raw)
    df = _normalise(raw)
    df, missing = _handle_missing(df)

    exact_dups = int(df.duplicated().sum())
    df = df.drop_duplicates()
    # 176 homes sold twice in the year. Keep only the latest sale so the same
    # property can never sit in both the training and the test split.
    df = df.sort_values("date")
    repeat_sales = int(df.duplicated(subset="id", keep="last").sum())
    df = df.drop_duplicates(subset="id", keep="last")

    # Domain rule first: 11+ bedrooms in a single-family home is a typo
    # (the record with 33 bedrooms has 1,620 sqft).
    bedroom_typos = int((df["bedrooms"] > 10).sum())
    df = df[df["bedrooms"] <= 10]

    # IQR rule in log space: price and living area are right-skewed, so the
    # rule is applied to their logarithms to avoid trimming normal large homes.
    before_iqr = len(df)
    mask = _iqr_mask(np.log(df["price"])) & _iqr_mask(np.log(df["sqft_living"].astype(float)))
    df = df[mask].copy()
    iqr_removed = before_iqr - len(df)

    df = df.reset_index(drop=True)
    for c in df.columns:
        if str(df[c].dtype) == "Int64":
            df[c] = df[c].astype("int64")
    summary = {
        "rows_before": rows_in,
        "rows_after": int(len(df)),
        **missing,
        "exact_duplicates_removed": exact_dups,
        "repeat_sales_removed": repeat_sales,
        "outliers_removed": int(bedroom_typos + iqr_removed),
        "outliers_bedroom_rule": bedroom_typos,
        "outliers_iqr": int(iqr_removed),
        "price_median": float(df["price"].median()),
    }
    log.info("rows before %d -> after %d", summary["rows_before"], summary["rows_after"])
    log.info("nulls %d (rows dropped %d, values imputed %d) -> %d",
             missing["nulls_before"], missing["rows_missing_key_fields"], missing["values_imputed"], missing["nulls_after"])
    log.info("duplicates removed: %d exact, %d repeat sales", exact_dups, repeat_sales)
    log.info("outliers removed: %d bedroom-rule, %d IQR (log price / log sqft)", bedroom_typos, iqr_removed)

    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(PROCESSED_DIR / "clean.csv", index=False)

    db = get_db()
    if db is not None:
        # JSON round-trip converts numpy scalars into BSON-friendly types.
        docs = json.loads(df.to_json(orient="records", date_format="iso"))
        for r in docs:
            r["date"] = pd.Timestamp(r["date"]).to_pydatetime()
            r["location"] = {"type": "Point", "coordinates": [r["long"], r["lat"]]}
        db.listings.delete_many({})
        db.listings.insert_many(docs, ordered=False)
        db.listings.create_index([("location", GEOSPHERE)])
        db.listings.create_index("zipcode")
        log.info("stored %d cleaned listings in MongoDB (2dsphere index)", len(docs))
    return df, summary
