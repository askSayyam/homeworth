"""Pydantic request/response models for the whole API."""
from __future__ import annotations

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

Role = Literal["user", "admin"]


# ---------- auth ----------
class UserCreate(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("name")
    @classmethod
    def tidy_name(cls, v: str) -> str:
        return " ".join(v.split())

    @field_validator("password")
    @classmethod
    def strong_password(cls, v: str) -> str:
        missing = []
        if not re.search(r"[a-z]", v):
            missing.append("a lowercase letter")
        if not re.search(r"[A-Z]", v):
            missing.append("an uppercase letter")
        if not re.search(r"\d", v):
            missing.append("a number")
        if not re.search(r"[^A-Za-z0-9]", v):
            missing.append("a symbol")
        if missing:
            raise ValueError("password needs " + ", ".join(missing))
        return v


class UserPublic(BaseModel):
    id: str
    name: str
    email: EmailStr
    role: Role
    created_at: datetime
    predictions: int | None = None


class Token(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserPublic


class RoleUpdate(BaseModel):
    role: Role


# ---------- prediction ----------
class HouseFeatures(BaseModel):
    """What a homeowner can tell us about their house."""

    model_config = ConfigDict(json_schema_extra={"example": {
        "zipcode": "98115", "lat": 47.6801, "long": -122.2989, "bedrooms": 3, "bathrooms": 2.0,
        "sqft_living": 1960, "sqft_lot": 5000, "floors": 1.0, "waterfront": 0, "view": 0,
        "condition": 3, "grade": 8, "sqft_basement": 600, "yr_built": 1958, "yr_renovated": 0}})

    zipcode: str = Field(pattern=r"^98\d{3}$")
    lat: float = Field(ge=47.1, le=47.8)
    long: float = Field(ge=-122.6, le=-121.3)
    bedrooms: int = Field(ge=0, le=10)
    bathrooms: float = Field(ge=0.5, le=8)
    sqft_living: int = Field(ge=300, le=10000)
    sqft_lot: int = Field(ge=500, le=1_700_000)
    floors: float = Field(ge=1, le=3.5)
    waterfront: int = Field(ge=0, le=1)
    view: int = Field(ge=0, le=4)
    condition: int = Field(ge=1, le=5)
    grade: int = Field(ge=1, le=13)
    sqft_basement: int = Field(ge=0, le=5000)
    yr_built: int = Field(ge=1900, le=2015)
    yr_renovated: int = Field(default=0, ge=0, le=2015)

    @model_validator(mode="after")
    def coherent(self) -> "HouseFeatures":
        if self.sqft_basement >= self.sqft_living:
            raise ValueError("basement area must be smaller than total living area")
        if self.yr_renovated and self.yr_renovated < self.yr_built:
            raise ValueError("renovation year cannot be before the build year")
        return self


class Driver(BaseModel):
    key: str
    label: str
    delta: float


class PredictResponse(BaseModel):
    id: str
    price: float
    low: float
    high: float
    confidence: float = Field(description="Nominal coverage of the low-high interval (0.8 = 80%)")
    price_per_sqft: float
    zip_median_price: float | None
    zip_median_ppsf: float | None
    area: str | None
    drivers: list[Driver]
    model_version: int
    algorithm: str
    created_at: datetime


class PredictionLog(BaseModel):
    id: str
    user_id: str
    user_email: str | None = None
    input: HouseFeatures
    price: float
    low: float
    high: float
    model_version: int
    created_at: datetime


class Page(BaseModel):
    items: list
    total: int
    limit: int
    skip: int


# ---------- comparables ----------
class Comparable(BaseModel):
    id: int
    price: float
    sold_on: datetime
    bedrooms: int
    bathrooms: float
    sqft_living: int
    grade: int
    yr_built: int
    zipcode: str
    lat: float
    long: float
    distance_km: float
    similarity: float


# ---------- saved properties (full CRUD) ----------
class PropertyBase(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    notes: str = Field(default="", max_length=1000)
    features: HouseFeatures
    estimate: float | None = Field(default=None, ge=0)
    low: float | None = None
    high: float | None = None


class PropertyCreate(PropertyBase):
    pass


class PropertyUpdate(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=80)
    notes: str | None = Field(default=None, max_length=1000)
    features: HouseFeatures | None = None
    estimate: float | None = Field(default=None, ge=0)
    low: float | None = None
    high: float | None = None


class PropertyOut(PropertyBase):
    id: str
    created_at: datetime
    updated_at: datetime
