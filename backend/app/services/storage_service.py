import mimetypes
import uuid
from uuid import UUID

from fastapi import HTTPException, status

from app.core.supabase import get_supabase_admin

COURSE_THUMBNAIL_BUCKET = "course-thumbnails"
MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024
ALLOWED_CONTENT_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
}


def _extension_for(content_type: str, filename: str | None) -> str:
    guessed = mimetypes.guess_extension(content_type or "") or ""
    if guessed == ".jpe":
        guessed = ".jpg"
    if guessed:
        return guessed.lstrip(".")

    if filename and "." in filename:
        return filename.rsplit(".", 1)[-1].lower()

    return "jpg"


def upload_course_thumbnail(
    course_id: UUID,
    file_bytes: bytes,
    content_type: str,
    filename: str | None = None,
) -> str:
    if len(file_bytes) > MAX_THUMBNAIL_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Thumbnail must be 5 MB or smaller",
        )

    if content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Thumbnail must be JPEG, PNG, WebP, or GIF",
        )

    ext = _extension_for(content_type, filename)
    object_path = f"{course_id}/{uuid.uuid4()}.{ext}"

    supabase = get_supabase_admin()
    bucket = supabase.storage.from_(COURSE_THUMBNAIL_BUCKET)

    try:
        bucket.upload(
            object_path,
            file_bytes,
            file_options={"content-type": content_type, "upsert": "true"},
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to upload thumbnail: {exc}",
        ) from exc

    return bucket.get_public_url(object_path)
