from __future__ import annotations

import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from typing import Any, Optional
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from fastapi import HTTPException, status

from app.core.config import settings

API_BASE = "https://video.bunnycdn.com"
TUS_UPLOAD_URL = "https://video.bunnycdn.com/tusupload"
TUS_EXPIRATION_SECONDS = 86400


@dataclass
class BunnyDirectUpload:
    video_id: str
    upload_url: str
    library_id: str
    expiration_time: int
    signature: str


@dataclass
class BunnyAssetDetails:
    video_id: str
    status: str
    duration_seconds: Optional[int]
    max_height: Optional[int]
    playback_hls_url: str


def _require_bunny() -> None:
    if settings.bunny_stream_enabled:
        return
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=(
            "Bunny Stream is not configured. Set BUNNY_STREAM_LIBRARY_ID, "
            "BUNNY_STREAM_API_KEY, and BUNNY_STREAM_CDN_HOSTNAME in backend/.env."
        ),
    )


def _api_url(path: str) -> str:
    return f"{API_BASE}{path}"


def _bunny_request(
    path: str,
    method: str = "GET",
    payload: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    _require_bunny()
    body = None
    if payload is not None:
        body = json.dumps(payload).encode("utf-8")
    req = Request(_api_url(path), method=method, data=body)
    req.add_header("AccessKey", settings.BUNNY_STREAM_API_KEY or "")
    req.add_header("Accept", "application/json")
    if body is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urlopen(req, timeout=30) as response:
            data = json.loads(response.read().decode("utf-8"))
    except HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="ignore")
        if exc.code == 404 or "not found" in (detail or "").lower():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Video not found in Bunny Stream. It may have been deleted or the upload did not finish.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Bunny Stream API error: {detail or exc.reason}",
        ) from exc
    except URLError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Bunny Stream API unreachable: {exc.reason}",
        ) from exc

    if not isinstance(data, dict):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Bunny Stream API returned an unexpected response.",
        )
    return data


def _playback_hls_url(video_id: str) -> str:
    host = (settings.BUNNY_STREAM_CDN_HOSTNAME or "").strip().rstrip("/")
    if host.startswith("https://"):
        host = host[len("https://") :]
    if host.startswith("http://"):
        host = host[len("http://") :]
    return f"https://{host}/{video_id}/playlist.m3u8"


def _tus_signature(video_id: str, expiration_time: int) -> str:
    library_id = settings.BUNNY_STREAM_LIBRARY_ID or ""
    api_key = settings.BUNNY_STREAM_API_KEY or ""
    source = f"{library_id}{api_key}{expiration_time}{video_id}"
    return hashlib.sha256(source.encode("utf-8")).hexdigest()


def map_bunny_video_status(raw_status: Any) -> str:
    """Map Bunny VideoModelStatus from GET /library/{id}/videos/{guid}."""
    if isinstance(raw_status, str):
        lowered = raw_status.lower()
        if lowered in {"finished", "ready"}:
            return "ready"
        if lowered in {"failed", "error", "uploadfailed"}:
            return "failed"
        if lowered in {"uploaded"}:
            return "uploaded"
        if lowered in {"processing", "transcoding", "encoding", "created"}:
            return "processing"
        return "pending_upload"

    if not isinstance(raw_status, int):
        return "pending_upload"

    if raw_status == 4:
        return "ready"
    if raw_status in {5, 6}:
        return "failed"
    if raw_status == 1:
        return "uploaded"
    if raw_status in {0, 2, 3, 7, 8}:
        return "processing"
    return "pending_upload"


def map_bunny_webhook_status(raw_status: Any) -> str:
    """Map Bunny Stream webhook Status field."""
    if not isinstance(raw_status, int):
        return "pending_upload"

    if raw_status in {3, 4}:
        return "ready"
    if raw_status in {5, 8}:
        return "failed"
    if raw_status == 6:
        return "uploading"
    if raw_status == 7:
        return "uploaded"
    if raw_status in {0, 1, 2}:
        return "processing"
    return "pending_upload"


def create_direct_upload(filename: str, max_duration_seconds: int = 21600) -> BunnyDirectUpload:
    del max_duration_seconds  # Bunny enforces limits in the library settings.
    library_id = settings.BUNNY_STREAM_LIBRARY_ID or ""
    result = _bunny_request(
        f"/library/{library_id}/videos",
        method="POST",
        payload={"title": filename},
    )
    video_id = result.get("guid")
    if not video_id:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Bunny Stream did not return a video ID.",
        )
    expiration_time = int(time.time()) + TUS_EXPIRATION_SECONDS
    signature = _tus_signature(video_id, expiration_time)
    return BunnyDirectUpload(
        video_id=video_id,
        upload_url=TUS_UPLOAD_URL,
        library_id=library_id,
        expiration_time=expiration_time,
        signature=signature,
    )


def get_asset_details(video_id: str) -> BunnyAssetDetails:
    library_id = settings.BUNNY_STREAM_LIBRARY_ID or ""
    result = _bunny_request(f"/library/{library_id}/videos/{video_id}")
    status_value = map_bunny_video_status(result.get("status"))
    duration = result.get("length")
    height = result.get("height")
    duration_seconds = int(duration) if isinstance(duration, (int, float)) else None
    max_height = int(height) if isinstance(height, (int, float)) else None
    return BunnyAssetDetails(
        video_id=video_id,
        status=status_value,
        duration_seconds=duration_seconds,
        max_height=max_height,
        playback_hls_url=_playback_hls_url(video_id),
    )


def verify_bunny_webhook_signature(
    body: bytes,
    signature_header: Optional[str],
    algorithm_header: Optional[str] = None,
    version_header: Optional[str] = None,
) -> bool:
    secret = (settings.BUNNY_STREAM_WEBHOOK_SECRET or "").strip()
    if not secret:
        return True
    if not signature_header:
        return False
    if version_header and version_header.strip().lower() != "v1":
        return False
    if algorithm_header and algorithm_header.strip().lower() != "hmac-sha256":
        return False
    expected = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
    received = signature_header.strip().lower()
    return hmac.compare_digest(expected, received)
