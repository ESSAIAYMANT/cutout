"""Background-removal providers.

remove.bg's self-service API shuts down on 2026-12-01 09:00 CET (see backend_rules).
Everything provider-specific lives behind `BackgroundRemover`, so a Leonardo.Ai or
other drop-in provider can replace `RemoveBgProvider` without touching the route
or the frontend.
"""

from __future__ import annotations

import asyncio
import io
import logging
import random
import zipfile
from dataclasses import dataclass, field
from typing import Protocol

import httpx
from PIL import Image

from .validation import ImageInfo

log = logging.getLogger("cutout.provider")

REMOVE_BG_URL = "https://api.remove.bg/v1.0/removebg"

TELEMETRY_HEADERS = (
    "X-Credits-Charged",
    "X-Width",
    "X-Height",
    "X-Type",
    "X-Foreground-Top",
    "X-Foreground-Left",
    "X-Foreground-Width",
    "X-Foreground-Height",
)


@dataclass
class CutoutResult:
    png: bytes
    telemetry: dict[str, str] = field(default_factory=dict)


class ProviderError(Exception):
    """An upstream failure translated into a user-facing message."""

    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


class BackgroundRemover(Protocol):
    async def remove(self, data: bytes, info: ImageInfo, *, size: str) -> CutoutResult: ...


# Plain-English messages from the HTTP error matrix in the rules file.
_USER_MESSAGES = {
    400: "We couldn't find a clear main subject in this photo. Try one with a person, product, animal or object.",
    402: "The service is at capacity right now. Try again later.",
    403: "The background service isn't configured correctly on the server. Check the API key.",
    429: "High traffic right now. Wait a few seconds and try again.",
    500: "Something went wrong processing your photo. Try again.",
}


def _first_error(resp: httpx.Response) -> tuple[str, str]:
    try:
        err = resp.json()["errors"][0]
        return err.get("code", "upstream_error"), err.get("title", "")
    except Exception:  # noqa: BLE001 - upstream body may be anything
        return "upstream_error", resp.text[:200]


def _compose_zip(blob: bytes) -> bytes:
    """remove.bg ZIP = color.jpg + alpha.png. Merge into one transparent PNG."""
    with zipfile.ZipFile(io.BytesIO(blob)) as zf:
        color = Image.open(io.BytesIO(zf.read("color.jpg"))).convert("RGB")
        alpha = Image.open(io.BytesIO(zf.read("alpha.png"))).convert("L")
    if alpha.size != color.size:
        alpha = alpha.resize(color.size, Image.Resampling.LANCZOS)
    color.putalpha(alpha)
    out = io.BytesIO()
    color.save(out, format="PNG", optimize=False)
    return out.getvalue()


def _ensure_png(blob: bytes) -> bytes:
    """Normalise any transparent output (e.g. WebP) to PNG."""
    if blob[:8] == b"\x89PNG\r\n\x1a\n":
        return blob
    with Image.open(io.BytesIO(blob)) as img:
        out = io.BytesIO()
        img.convert("RGBA").save(out, format="PNG")
        return out.getvalue()


class RemoveBgProvider:
    MAX_429_RETRIES = 3

    def __init__(self, api_key: str, client: httpx.AsyncClient, png_max_megapixels: float = 10.0):
        self._key = api_key
        self._client = client
        self._png_max_mp = png_max_megapixels

    async def remove(self, data: bytes, info: ImageInfo, *, size: str) -> CutoutResult:
        if not self._key:
            raise ProviderError(503, "missing_api_key", _USER_MESSAGES[403])

        # Rule: never request format=png above 10 MP — use zip and composite locally.
        fmt = "png" if info.megapixels <= self._png_max_mp else "zip"

        resp = await self._post_with_retries(data, info, size=size, fmt=fmt)
        telemetry = {h: resp.headers[h] for h in TELEMETRY_HEADERS if h in resp.headers}
        log.info(
            "remove.bg ok size=%s format=%s credits=%s type=%s",
            size,
            fmt,
            telemetry.get("X-Credits-Charged", "?"),
            telemetry.get("X-Type", "?"),
        )

        body = resp.content
        if fmt == "zip":
            png = await asyncio.to_thread(_compose_zip, body)
        else:
            png = await asyncio.to_thread(_ensure_png, body)
        return CutoutResult(png=png, telemetry=telemetry)

    async def _post_with_retries(
        self, data: bytes, info: ImageInfo, *, size: str, fmt: str
    ) -> httpx.Response:
        attempt_429 = 0
        retried_5xx = False

        while True:
            # Exactly one image source per request: image_file only.
            files = {"image_file": (f"upload.{info.kind}", data, info.mime)}
            form = {"size": size, "format": fmt}
            try:
                resp = await self._client.post(
                    REMOVE_BG_URL,
                    headers={"X-Api-Key": self._key},
                    data=form,
                    files=files,
                )
            except httpx.TimeoutException as exc:
                raise ProviderError(504, "upstream_timeout", _USER_MESSAGES[500]) from exc
            except httpx.HTTPError as exc:
                raise ProviderError(502, "upstream_unreachable", _USER_MESSAGES[500]) from exc

            if resp.status_code == 200:
                return resp

            code, title = _first_error(resp)

            if resp.status_code == 429 and attempt_429 < self.MAX_429_RETRIES:
                retry_after = resp.headers.get("Retry-After")
                base = float(retry_after) if retry_after and retry_after.isdigit() else 2**attempt_429
                delay = base + random.uniform(0, 0.5)  # jitter: ~1s -> 2s -> 4s
                log.warning("remove.bg 429, retrying in %.1fs", delay)
                attempt_429 += 1
                await asyncio.sleep(delay)
                continue

            if resp.status_code >= 500 and not retried_5xx:
                log.warning("remove.bg %s, retrying once in 2s", resp.status_code)
                retried_5xx = True
                await asyncio.sleep(2)
                continue

            log.error("remove.bg failed status=%s code=%s title=%s", resp.status_code, code, title)
            raise self._translate(resp.status_code, code)

    @staticmethod
    def _translate(status: int, code: str) -> ProviderError:
        if status == 400:
            return ProviderError(422, code, _USER_MESSAGES[400])
        if status == 402:
            # Admin alert hook goes here.
            return ProviderError(503, code, _USER_MESSAGES[402])
        if status in (401, 403):
            # DevOps alert hook goes here — the key is broken or revoked.
            return ProviderError(503, code, _USER_MESSAGES[403])
        if status == 429:
            return ProviderError(429, code, _USER_MESSAGES[429])
        return ProviderError(502, code, _USER_MESSAGES[500])
