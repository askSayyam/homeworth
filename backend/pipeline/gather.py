"""Stage 1 - Data gathering.

Collects the King County house-sales dataset (Kaggle: harlfoxem/
housesalesprediction, 21,613 sales, May 2014 - May 2015) through the public
Kaggle API (kagglehub), validates every raw record against the `RawHouse`
Pydantic model, logs and rejects invalid records, and stores the accepted raw
records both in a versioned `data/raw/v<N>/` folder and in the MongoDB
`raw_houses` collection.
"""
from __future__ import annotations

import hashlib
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd
from pydantic import BaseModel, Field, ValidationError, field_validator, model_validator

from pipeline.common import KAGGLE_DATASET, KAGGLE_FILE, RAW_DIR, get_db, get_logger

log = get_logger("stage1.gather")


class RawHouse(BaseModel):
    """Structure of one raw sale record as published by Kaggle."""

    id: int
    date: datetime
    price: float = Field(gt=0)
    bedrooms: int = Field(ge=0)
    bathrooms: float = Field(ge=0)
    sqft_living: int = Field(gt=0)
    sqft_lot: int = Field(gt=0)
    floors: float = Field(ge=1)
    waterfront: int = Field(ge=0, le=1)
    view: int = Field(ge=0, le=4)
    condition: int = Field(ge=1, le=5)
    grade: int = Field(ge=1, le=13)
    sqft_above: int = Field(ge=0)
    sqft_basement: int = Field(ge=0)
    yr_built: int = Field(ge=1850, le=2016)
    yr_renovated: int = Field(ge=0, le=2016)
    zipcode: str
    lat: float = Field(ge=47.0, le=48.0)
    long: float = Field(ge=-123.0, le=-121.0)
    sqft_living15: int = Field(gt=0)
    sqft_lot15: int = Field(gt=0)

    @field_validator("date", mode="before")
    @classmethod
    def parse_kaggle_date(cls, v: object) -> object:
        # Kaggle stores dates as "20141013T000000"
        if isinstance(v, str) and "T" in v:
            return datetime.strptime(v[:8], "%Y%m%d")
        return v

    @field_validator("zipcode", mode="before")
    @classmethod
    def zip_as_text(cls, v: object) -> str:
        z = str(v).strip().split(".")[0]
        if not (len(z) == 5 and z.startswith("98")):
            raise ValueError(f"not a King County zipcode: {v!r}")
        return z

    @model_validator(mode="after")
    def consistent_record(self) -> "RawHouse":
        # A sold dwelling with no bathroom at all is a data-entry error.
        if self.bathrooms == 0:
            raise ValueError("dwelling has 0 bathrooms")
        # Living area must equal above-ground + basement area.
        if abs(self.sqft_above + self.sqft_basement - self.sqft_living) > 10:
            raise ValueError("sqft_living != sqft_above + sqft_basement")
        if self.yr_renovated and self.yr_renovated < self.yr_built:
            raise ValueError("renovated before it was built")
        return self


def _download() -> Path:
    """Fetch the CSV from Kaggle (public dataset, cached by kagglehub)."""
    import kagglehub

    folder = Path(kagglehub.dataset_download(KAGGLE_DATASET))
    return folder / KAGGLE_FILE


def _next_version() -> int:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    existing = [int(p.name[1:]) for p in RAW_DIR.glob("v*") if p.name[1:].isdigit()]
    return max(existing, default=0) + 1


def gather(source: Path | None = None) -> tuple[pd.DataFrame, dict]:
    """Run stage 1. Returns the validated raw DataFrame and a summary dict."""
    src = source or _download()
    version = _next_version()
    out_dir = RAW_DIR / f"v{version}"
    out_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, out_dir / KAGGLE_FILE)
    log.info("source %s -> %s", src.name, out_dir)

    frame = pd.read_csv(out_dir / KAGGLE_FILE, dtype={"zipcode": str})
    accepted: list[dict] = []
    rejected: list[dict] = []
    for record in frame.to_dict(orient="records"):
        try:
            accepted.append(RawHouse.model_validate(record).model_dump())
        except ValidationError as err:
            reason = "; ".join(e["msg"] for e in err.errors())
            rejected.append({"id": record.get("id"), "reason": reason})

    with open(out_dir / "rejected.jsonl", "w", encoding="utf-8") as fh:
        for r in rejected:
            fh.write(json.dumps(r, default=str) + "\n")
    for r in rejected[:5]:
        log.info("rejected id=%s  %s", r["id"], r["reason"])
    if len(rejected) > 5:
        log.info("... %d more rejected records in rejected.jsonl", len(rejected) - 5)

    raw = pd.DataFrame(accepted)
    summary = {
        "dataset_version": version,
        "source": f"kaggle:{KAGGLE_DATASET}",
        "rows_read": int(len(frame)),
        "rows_accepted": int(len(raw)),
        "rows_rejected": int(len(rejected)),
        "columns": int(frame.shape[1]),
        "sha256": hashlib.sha256((out_dir / KAGGLE_FILE).read_bytes()).hexdigest(),
        "gathered_at": datetime.now(timezone.utc).isoformat(),
    }
    (out_dir / "manifest.json").write_text(json.dumps(summary, indent=2))

    db = get_db()
    if db is not None:
        db.raw_houses.delete_many({})
        docs = [{**r, "dataset_version": version} for r in accepted]
        db.raw_houses.insert_many(docs, ordered=False)
        log.info("stored %d raw records in MongoDB raw_houses", len(docs))

    log.info(
        "read %d rows / %d columns -> accepted %d, rejected %d",
        summary["rows_read"], summary["columns"], summary["rows_accepted"], summary["rows_rejected"],
    )
    return raw, summary
