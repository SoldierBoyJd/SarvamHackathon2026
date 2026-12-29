import json
import logging
import secrets
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from starlette.exceptions import HTTPException

from . import (
    ai,
    auth,
    calls,
    content,
    demo_calls,
    devices,
    families,
    media,
    messages,
    push,
    realtime,
    sharing,
    speech,
)
from .cache import close_redis
from .compression import BrotliMiddleware
from .core import DB, cfg, engine
from .rate import check_rate


@asynccontextmanager
async def lifespan(app):
    yield
    await close_redis()
    await engine.dispose()


app = FastAPI(
    title="Apnaa",
    lifespan=lifespan,
    openapi_url="/openapi.json" if cfg.environment == "development" else None,
)
app.add_middleware(GZipMiddleware, minimum_size=512)
app.add_middleware(BrotliMiddleware, minimum_size=512)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=cfg.origins,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "X-Apnaa"],
)


def error(code, reason):
    return JSONResponse({"error": reason}, status_code=code)


@app.exception_handler(HTTPException)
async def http_error(request, e):
    return error(e.status_code, e.detail)


@app.exception_handler(RequestValidationError)
async def invalid(request, e):
    return error(422, "invalid_input")


async def dispatch(request, call_next):
    write = request.method not in ("GET", "OPTIONS", "HEAD")
    client_ip = request.client.host if request.client else "unknown"
    if not await check_rate(
        (client_ip, request.url.path.endswith("/exchange")),
        15 if request.url.path.endswith("/exchange") else 240,
    ):
        return error(429, "rate_limit")
    if write and (
        request.headers.get("origin") not in cfg.origins or request.headers.get("x-apnaa") != "1"
    ):
        return error(403, "csrf")
    if write:
        # Require explicit framing. Reject chunked uploads before body parsing.
        size = request.headers.get("content-length", "0")
        if "content-length" not in request.headers:
            async for chunk in request.stream():
                if chunk:
                    return error(411, "length_required")
        if (
            "transfer-encoding" in request.headers
            or not size.isdigit()
            or len(size) > 8
            or int(size) > 1500000
        ):
            return error(413, "too_large")
    return await call_next(request)


@app.middleware("http")
async def protect(request: Request, call_next):
    rid = secrets.token_hex(12)
    start = time.monotonic()
    try:
        response = await dispatch(request, call_next)
    except IntegrityError:
        response = error(409, "conflict")
    except (SQLAlchemyError, OSError, TimeoutError):
        response = error(503, "unavailable")
    except Exception:  # noqa: BLE001 - suppress payload-bearing exceptions at the boundary
        response = error(500, "internal")
    response.headers.update(
        {
            "X-Request-ID": rid,
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "no-referrer",
        }
    )
    if cfg.environment == "production":
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
    logging.getLogger("uvicorn.error").info(
        json.dumps(
            {
                "request_id": rid,
                "status": response.status_code,
                "ms": round((time.monotonic() - start) * 1000),
            }
        )
    )
    return response


@app.get("/health")
async def health() -> dict[str, bool]:
    return {"alive": True}


@app.get("/ready")
async def ready(db: DB) -> dict[str, bool]:
    await db.execute(text("SELECT provider_session FROM sessions LIMIT 0"))
    return {"ready": True}


for module in (
    auth,
    families,
    devices,
    realtime,
    messages,
    ai,
    media,
    calls,
    sharing,
    push,
    content,
    demo_calls,
    speech,
):
    app.include_router(module.router, prefix="/api/v1")
