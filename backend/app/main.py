"""HomeWorth API: FastAPI app factory.

The trained model and its transformers are loaded once in the lifespan
handler and stored on app.state; requests never reload them."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import db
from app.core.config import get_settings
from app.errors import ModelUnavailable, register_exception_handlers
from app.routers import admin, auth, metrics, predict, properties
from app.services.model_service import load_bundle

log = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        app.state.model = load_bundle()
        log.info("model v%s (%s) loaded into memory", app.state.model.version, app.state.model.algorithm)
    except ModelUnavailable as exc:
        app.state.model = None
        log.warning("no model loaded: %s", exc.message)
    try:
        await db.ensure_indexes()
    except Exception as exc:  # API still starts; DB-backed routes answer 503
        log.warning("MongoDB not ready at startup (%s)", type(exc).__name__)
    yield
    await db.close()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="HomeWorth API", version="1.0.0", lifespan=lifespan,
                  description="King County house-price valuation: auth, prediction, metrics, comparables.")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.frontend_origin],  # only the Next.js frontend
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )
    register_exception_handlers(app)
    for r in (auth.router, predict.router, properties.router, metrics.router, admin.router):
        app.include_router(r)

    @app.get("/", include_in_schema=False)
    async def root() -> dict:
        return {"name": "HomeWorth API", "docs": "/docs", "health": "/health"}

    @app.get("/health", tags=["meta"])
    async def health() -> dict:
        m = getattr(app.state, "model", None)
        return {"status": "ok", "model_version": m.version if m else None}

    return app


app = create_app()
