"""Cutout API — FastAPI proxy in front of remove.bg.

Run:  uvicorn app.main:app --reload --port 8000   (from the backend/ folder)
"""

from __future__ import annotations

import logging
import math
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from .config import settings
from .providers import TELEMETRY_HEADERS, ProviderError, RemoveBgProvider
from .rate_limit import RateLimiter
from .validation import ValidationError, inspect_image

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("cutout")

ALLOWED_SIZES = {"preview", "full", "auto"}


@asynccontextmanager
async def lifespan(app: FastAPI):
    client = httpx.AsyncClient(timeout=httpx.Timeout(90.0, connect=10.0))
    app.state.provider = RemoveBgProvider(
        settings.remove_bg_api_key, client, png_max_megapixels=settings.png_max_megapixels
    )
    app.state.limiter = RateLimiter(settings.rate_limit_per_minute)
    if not settings.remove_bg_api_key:
        log.warning("REMOVE_BG_API_KEY is not set — /api/remove-bg will return 503.")
    try:
        yield
    finally:
        await client.aclose()


app = FastAPI(title="Cutout API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
    expose_headers=[*TELEMETRY_HEADERS, "Retry-After"],
    max_age=600,
)


def error(status: int, code: str, message: str, headers: dict[str, str] | None = None) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status, headers=headers)


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


@app.get("/api/health")
async def health() -> dict:
    return {
        "ok": True,
        "provider": "remove.bg",
        "configured": bool(settings.remove_bg_api_key),
        "max_upload_mb": settings.max_upload_mb,
        "accepted": ["image/jpeg", "image/png", "image/webp"],
    }


@app.post(
    "/api/remove-bg",
    responses={200: {"content": {"image/png": {}}, "description": "Transparent PNG cutout"}},
)
async def remove_bg(
    request: Request,
    image_file: UploadFile = File(..., description="JPG, PNG or WebP"),
    size: str = Form(settings.remove_bg_size),
):
    wait = request.app.state.limiter.check(client_ip(request))
    if wait:
        return error(
            429,
            "rate_limited",
            "You're sending images quickly. Wait a moment and try again.",
            headers={"Retry-After": str(math.ceil(wait))},
        )

    if size not in ALLOWED_SIZES:
        return error(400, "invalid_size", "Size must be preview, full or auto.")

    # Read at most limit+1 bytes so oversized uploads are rejected without buffering them fully.
    data = await image_file.read(settings.max_upload_bytes + 1)
    await image_file.close()

    try:
        info = inspect_image(
            data,
            max_bytes=settings.max_upload_bytes,
            max_megapixels=settings.max_input_megapixels,
        )
    except ValidationError as exc:
        return error(exc.status, exc.code, exc.message)

    try:
        result = await request.app.state.provider.remove(data, info, size=size)
    except ProviderError as exc:
        return error(exc.status, exc.code, exc.message)
    finally:
        del data

    return Response(
        content=result.png,
        media_type="image/png",
        headers={**result.telemetry, "Cache-Control": "no-store"},
    )
