import mimetypes

from fastapi import HTTPException, status

MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024
ALLOWED_CONTENT_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
}
_CONTENT_TYPE_ALIASES = {
    "image/jpg": "image/jpeg",
    "image/pjpeg": "image/jpeg",
    "image/x-png": "image/png",
}


def _sniff_image_content_type(file_bytes: bytes) -> str | None:
    if file_bytes.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if file_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if file_bytes[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    if (
        len(file_bytes) >= 12
        and file_bytes[:4] == b"RIFF"
        and file_bytes[8:12] == b"WEBP"
    ):
        return "image/webp"
    return None


def _normalize_content_type(
    content_type: str,
    filename: str | None,
    file_bytes: bytes,
) -> str:
    normalized = _CONTENT_TYPE_ALIASES.get(
        (content_type or "").split(";")[0].strip().lower(),
        (content_type or "").split(";")[0].strip().lower(),
    )
    if normalized in ALLOWED_CONTENT_TYPES:
        return normalized

    sniffed = _sniff_image_content_type(file_bytes)
    if sniffed:
        return sniffed

    if filename:
        guessed, _ = mimetypes.guess_type(filename)
        if guessed:
            guessed = _CONTENT_TYPE_ALIASES.get(guessed, guessed)
            if guessed in ALLOWED_CONTENT_TYPES:
                return guessed

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Thumbnail must be JPEG, PNG, WebP, or GIF",
    )


def validate_thumbnail_bytes(
    file_bytes: bytes,
    content_type: str,
    filename: str | None = None,
) -> str:
    if len(file_bytes) > MAX_THUMBNAIL_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Thumbnail must be 5 MB or smaller",
        )
    return _normalize_content_type(content_type, filename, file_bytes)
