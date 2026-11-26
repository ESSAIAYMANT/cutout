"""Upload validation: magic bytes first, then a real decode for dimensions.

The browser-supplied Content-Type and file extension are never trusted.
"""

from __future__ import annotations

import io
from dataclasses import dataclass

from PIL import Image, UnidentifiedImageError

# Guard against decompression bombs while still allowing 50 MP inputs.
Image.MAX_IMAGE_PIXELS = 60_000_000


@dataclass(frozen=True)
class ImageInfo:
    kind: str  # "jpeg" | "png" | "webp"
    mime: str
    width: int
    height: int

    @property
    def megapixels(self) -> float:
        return (self.width * self.height) / 1_000_000


class ValidationError(Exception):
    def __init__(self, code: str, message: str, status: int = 400):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


def sniff_kind(head: bytes) -> str | None:
    """Identify JPG / PNG / WebP from their file signatures."""
    if head[:3] == b"\xff\xd8\xff":
        return "jpeg"
    if head[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if len(head) >= 12 and head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp"
    return None


_MIME = {"jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp"}
_PIL_FORMAT = {"jpeg": "JPEG", "png": "PNG", "webp": "WEBP"}


def inspect_image(data: bytes, *, max_bytes: int, max_megapixels: float) -> ImageInfo:
    if not data:
        raise ValidationError("empty_file", "The uploaded file is empty.")

    if len(data) > max_bytes:
        raise ValidationError(
            "file_too_large",
            f"This file is {len(data) / 1_048_576:.1f} MB. "
            f"The limit is {max_bytes // 1_048_576} MB.",
            status=413,
        )

    kind = sniff_kind(data[:16])
    if kind is None:
        raise ValidationError(
            "unsupported_format",
            "This file isn't a JPG, PNG or WebP image. Export it in one of those formats and try again.",
            status=415,
        )

    try:
        with Image.open(io.BytesIO(data)) as img:
            if img.format != _PIL_FORMAT[kind]:
                raise ValidationError(
                    "unsupported_format",
                    "The file contents don't match an image format we support.",
                    status=415,
                )
            width, height = img.size
            img.verify()  # cheap structural integrity check
    except ValidationError:
        raise
    except Image.DecompressionBombError as exc:
        raise ValidationError(
            "image_too_large",
            f"The image resolution is too high. Keep it under {max_megapixels:.0f} megapixels.",
            status=413,
        ) from exc
    except (UnidentifiedImageError, OSError, SyntaxError) as exc:
        raise ValidationError(
            "corrupt_image",
            "The image looks damaged and can't be read. Try re-saving it.",
        ) from exc

    info = ImageInfo(kind=kind, mime=_MIME[kind], width=width, height=height)
    if info.megapixels > max_megapixels:
        raise ValidationError(
            "image_too_large",
            f"The image is {info.megapixels:.1f} megapixels. Keep it under {max_megapixels:.0f}.",
            status=413,
        )
    return info
