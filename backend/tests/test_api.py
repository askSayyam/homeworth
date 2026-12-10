"""API security and CRUD tests. Needs a running MongoDB (uses a throwaway
database) and a trained model (python -m pipeline.run)."""
from __future__ import annotations

import os
import uuid
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient

os.environ["MONGO_DB"] = "homeworth_test"

from app.core.config import get_settings  # noqa: E402
from app.main import create_app  # noqa: E402

HOUSE = {"zipcode": "98115", "lat": 47.6801, "long": -122.2989, "bedrooms": 3, "bathrooms": 2.0,
         "sqft_living": 1960, "sqft_lot": 5000, "floors": 1.0, "waterfront": 0, "view": 0,
         "condition": 3, "grade": 8, "sqft_basement": 600, "yr_built": 1958, "yr_renovated": 0}
PASSWORD = "Survey-Stake-42"


@pytest.fixture(scope="module")
def client():
    get_settings.cache_clear()
    with TestClient(create_app()) as c:
        yield c
        from pymongo import MongoClient
        MongoClient(get_settings().mongo_uri).drop_database("homeworth_test")


def _register_and_login(client: TestClient, role: str = "user") -> tuple[str, str]:
    email = f"{uuid.uuid4().hex[:8]}@example.com"
    r = client.post("/register", json={"name": "Test User", "email": email, "password": PASSWORD})
    assert r.status_code == 201, r.text
    assert "password" not in r.text and "hash" not in r.text
    if role == "admin":
        from pymongo import MongoClient
        MongoClient(get_settings().mongo_uri)["homeworth_test"].users.update_one({"email": email}, {"$set": {"role": "admin"}})
    r = client.post("/token", data={"username": email, "password": PASSWORD})
    assert r.status_code == 200, r.text
    return r.json()["access_token"], email


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_model_loaded_once_at_startup(client):
    assert client.app.state.model is not None
    first = client.app.state.model
    client.get("/health")
    assert client.app.state.model is first


def test_weak_password_rejected(client):
    r = client.post("/register", json={"name": "Weak", "email": "weak@example.com", "password": "password"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "validation_error"


def test_duplicate_email_conflict(client):
    _, email = _register_and_login(client)
    r = client.post("/register", json={"name": "Again", "email": email, "password": PASSWORD})
    assert r.status_code == 409


def test_bad_login_is_generic(client):
    r = client.post("/token", data={"username": "nobody@example.com", "password": PASSWORD})
    assert r.status_code == 401
    assert r.json()["error"]["message"] == "Email or password is incorrect."


def test_token_carries_id_role_expiry(client):
    token, _ = _register_and_login(client)
    payload = jwt.decode(token, options={"verify_signature": False})
    assert {"sub", "role", "exp"} <= payload.keys()
    assert payload["exp"] - payload["iat"] <= 30 * 60


def test_predict_requires_token(client):
    assert client.post("/predict", json=HOUSE).status_code == 401
    assert client.get("/metrics").status_code == 401
    assert client.get("/predictions/me").status_code == 401


def test_expired_and_forged_tokens_rejected(client):
    s = get_settings()
    past = datetime.now(timezone.utc) - timedelta(hours=1)
    expired = jwt.encode({"sub": "0" * 24, "role": "user", "type": "access", "exp": past}, s.jwt_secret, algorithm="HS256")
    r = client.post("/predict", json=HOUSE, headers=auth(expired))
    assert r.status_code == 401 and r.json()["error"]["code"] == "token_expired"
    forged = jwt.encode({"sub": "0" * 24, "role": "admin", "type": "access",
                         "exp": datetime.now(timezone.utc) + timedelta(minutes=5)}, "not-the-secret-" * 3, algorithm="HS256")
    assert client.post("/predict", json=HOUSE, headers=auth(forged)).status_code == 401


def test_predict_logs_and_returns_interval(client):
    token, _ = _register_and_login(client)
    r = client.post("/predict", json=HOUSE, headers=auth(token))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["low"] <= body["price"] <= body["high"]
    assert 0 < body["confidence"] <= 1 and body["drivers"]
    history = client.get("/predictions/me", headers=auth(token)).json()
    assert history["total"] == 1 and history["items"][0]["price"] == pytest.approx(body["price"])


def test_admin_routes_forbidden_for_users(client):
    token, _ = _register_and_login(client)
    assert client.get("/admin/users", headers=auth(token)).status_code == 403
    assert client.post("/admin/model/reload", headers=auth(token)).status_code == 403
    admin_token, _ = _register_and_login(client, role="admin")
    assert client.get("/admin/users", headers=auth(admin_token)).status_code == 200


def test_saved_property_crud_round_trip(client):
    token, _ = _register_and_login(client)
    h = auth(token)
    created = client.post("/properties", json={"label": "Wedgwood rambler", "features": HOUSE, "estimate": 640000}, headers=h)
    assert created.status_code == 201
    pid = created.json()["id"]
    assert client.get(f"/properties/{pid}", headers=h).json()["label"] == "Wedgwood rambler"
    updated = client.put(f"/properties/{pid}", json={"notes": "Corner lot"}, headers=h)
    assert updated.status_code == 200 and updated.json()["notes"] == "Corner lot"
    listed = client.get("/properties", params={"q": "wedgwood", "sort": "value_high"}, headers=h).json()
    assert listed["total"] == 1
    assert client.delete(f"/properties/{pid}", headers=h).status_code == 204
    assert client.get(f"/properties/{pid}", headers=h).status_code == 404


def test_comparables_near_subject(client):
    token, _ = _register_and_login(client)
    r = client.get("/comps", params={"lat": HOUSE["lat"], "long": HOUSE["long"], "sqft_living": 1960, "grade": 8}, headers=auth(token))
    assert r.status_code == 200 and len(r.json()) == 6
    assert all(c["distance_km"] <= 3 for c in r.json())
