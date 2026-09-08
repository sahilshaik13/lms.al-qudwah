from __future__ import annotations

import hashlib
import hmac
import json
import logging
import time
from dataclasses import dataclass
from typing import Any, Optional
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from fastapi import HTTPException, status

from app.core.config import settings
from app.core.redis_client import get_redis

logger = logging.getLogger(__name__)
_unsigned_playback_warned = False

# Redis cache key prefix for Bunny assets
_BUNNY_CACHE_PREFIX = "lms:bunny"


def _cache_get(key: str) -> dict | None:
    """Return a cached dict from Redis, or None on miss/error."""
    client = get_redis()
    if not client:
        return None
    try:
        import json
        raw = client.get(key)
        if raw:
            return json.loads(raw)
    except Exception as exc:
        logger.debug("Bunny cache GET %s failed: %s", key, exc)
    return None


def _cache_set(key: str, payload: dict, ttl: int) -> None:
    """Store a dict in Redis with a TTL. Fails silently."""
    client = get_redis()
    if not client:
        return
    try:
        import json
        client.setex(key, ttl, json.dumps(payload, default=str))
    except Exception as exc:
        logger.debug("Bunny cache SET %s failed: %s", key, exc)


def _cache_del(video_id: str) -> None:
    """Delete all cache keys for a video_id. Fails silently."""
    client = get_redis()
    if not client:
        return
    try:
        client.delete(
            f"{_BUNNY_CACHE_PREFIX}:video:{video_id}",
            f"{_BUNNY_CACHE_PREFIX}:stats:{video_id}",
        )
    except Exception as exc:
        logger.debug("Bunny cache DEL %s failed: %s", video_id, exc)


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
    thumbnail_url: Optional[str] = None
    encode_progress: Optional[int] = None
    views: Optional[int] = None
    total_watch_time: Optional[int] = None
    average_watch_time: Optional[int] = None


@dataclass
class BunnyVideoStatistics:
    views: int = 0
    total_watch_time: int = 0
    average_watch_time: int = 0


def _bunny_library_id() -> str:
    return (settings.BUNNY_STREAM_LIBRARY_ID or "").strip()


def _bunny_api_key() -> str:
    return (settings.BUNNY_STREAM_API_KEY or "").strip()


def _require_bunny() -> None:
    if settings.bunny_stream_enabled:
        return
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail=(
            "Video hosting is not configured. Set BUNNY_STREAM_LIBRARY_ID, "
            "BUNNY_STREAM_API_KEY, and BUNNY_STREAM_CDN_HOSTNAME on the backend."
        ),
    )


def _api_url(path: str) -> str:
    return f"{API_BASE}{path}"


def _parse_bunny_error(raw: str) -> str:
    text = (raw or "").strip()
    if not text:
        return "Unknown video service error."
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        return text
    if isinstance(data, dict):
        message = data.get("Message") or data.get("message")
        if message:
            return str(message)
    return text


def _raise_bunny_http_error(exc: HTTPError) -> None:
    raw = exc.read().decode("utf-8", errors="ignore")
    detail = _parse_bunny_error(raw)
    
    if exc.code in (401, 403) or "401" in raw or "denied" in detail.lower():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Bunny Stream authentication failed. Use the library-specific API key from "
                "Stream → Your Library → API (AccessKey header), not your main Bunny account key."
            ),
        ) from exc
        
    if exc.code == 404 or "not found" in detail.lower():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Video not found. It may have been deleted or the upload did not finish.",
        ) from exc
        
    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=f"Video service error: {detail or exc.reason}",
    ) from exc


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
    req.add_header("AccessKey", _bunny_api_key())
    req.add_header("Accept", "application/json")
    if body is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urlopen(req, timeout=30) as response:
            data = json.loads(response.read().decode("utf-8"))
    except HTTPError as exc:
        _raise_bunny_http_error(exc)
    except URLError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Video service unreachable: {exc.reason}",
        ) from exc

    if not isinstance(data, dict):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Video service returned an unexpected response.",
        )
    return data


def _cdn_hostname() -> str:
    host = (settings.BUNNY_STREAM_CDN_HOSTNAME or "").strip().rstrip("/")
    if host.startswith("https://"):
        host = host[len("https://") :]
    if host.startswith("http://"):
        host = host[len("http://") :]
    return host


def _sign_playback_url(video_id: str, path: str) -> str:
    """Bunny Stream CDN token auth — https://docs.bunny.net/docs/stream-security-token-authentication"""
    global _unsigned_playback_warned
    token_key = (settings.BUNNY_STREAM_TOKEN_KEY or "").strip()
    if not token_key:
        if not _unsigned_playback_warned:
            logger.warning(
                "BUNNY_STREAM_TOKEN_KEY is not set — playback URLs are unsigned (set for P0 production)"
            )
            _unsigned_playback_warned = True
        return f"https://{_cdn_hostname()}{path}"

    expires = int(time.time()) + int(settings.BUNNY_STREAM_TOKEN_EXPIRY_SECONDS)
    token = hashlib.sha256(f"{token_key}{video_id}{expires}".encode()).hexdigest()
    return f"https://{_cdn_hostname()}{path}?token={token}&expires={expires}"


def _playback_hls_url(video_id: str) -> str:
    return _sign_playback_url(video_id, f"/{video_id}/playlist.m3u8")


_CAPTION_LABELS: dict[str, str] = {
    "en": "English",
    "ar": "Arabic",
    "fr": "French",
    "es": "Spanish",
    "ur": "Urdu",
}


def build_caption_url(video_id: str, srclang: str) -> str:
    """Signed VTT URL for a Bunny Stream caption track."""
    lang = (srclang or "en").strip().lower()
    return _sign_playback_url(video_id, f"/{video_id}/captions/{lang}.vtt")


def caption_tracks_for_video(
    video_id: str, languages: list[str]
) -> list[dict[str, str]]:
    tracks: list[dict[str, str]] = []
    for lang in languages:
        code = (lang or "").strip().lower()
        if not code:
            continue
        tracks.append(
            {
                "lang": code,
                "label": _CAPTION_LABELS.get(code, code.upper()),
                "url": build_caption_url(video_id, code),
            }
        )
    return tracks


def _tus_signature(video_id: str, expiration_time: int) -> str:
    library_id = _bunny_library_id()
    api_key = _bunny_api_key()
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

    if raw_status == 4 or raw_status == 8:
        return "ready"
    if raw_status in {5, 6}:
        return "failed"
    if raw_status == 1:
        return "uploaded"
    if raw_status in {0, 2, 3, 7}:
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


def build_thumbnail_url(video_id: str, thumbnail_file_name: Optional[str] = None) -> Optional[str]:
    host = _cdn_hostname()
    if not host or not video_id:
        return None
    file_name = (thumbnail_file_name or "thumbnail.jpg").lstrip("/")
    return f"https://{host}/{video_id}/{file_name}"


def get_video(video_id: str, *, bypass_cache: bool = False) -> dict[str, Any]:
    """Fetch Bunny video metadata, cached in Redis for REDIS_CACHE_TTL_LESSON_SECONDS."""
    cache_key = f"{_BUNNY_CACHE_PREFIX}:video:{video_id}"
    if not bypass_cache:
        cached = _cache_get(cache_key)
        if cached is not None:
            return cached
    library_id = _bunny_library_id()
    data = _bunny_request(f"/library/{library_id}/videos/{video_id}")
    _cache_set(cache_key, data, settings.REDIS_CACHE_TTL_LESSON_SECONDS)
    return data


def update_video(
    video_id: str,
    *,
    title: Optional[str] = None,
    chapters: Optional[list[dict[str, Any]]] = None,
    moments: Optional[list[dict[str, Any]]] = None,
    thumbnail_time_ms: Optional[int] = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {}
    if title is not None:
        payload["title"] = title.strip() or title
    if chapters is not None:
        payload["chapters"] = chapters
    if moments is not None:
        payload["moments"] = moments
    if thumbnail_time_ms is not None:
        payload["thumbnailTime"] = thumbnail_time_ms
    if not payload:
        return get_video(video_id)
    library_id = _bunny_library_id()
    result = _bunny_request(
        f"/library/{library_id}/videos/{video_id}",
        method="POST",
        payload=payload,
    )
    # Bust cached metadata so next read reflects the update
    _cache_del(video_id)
    return result



def sync_video_title(video_id: str, title: str) -> None:
    cleaned = (title or "").strip()
    if not cleaned or not settings.bunny_stream_enabled:
        return
    update_video(video_id, title=cleaned)


def chapters_to_bunny(chapters: list[dict]) -> list[dict[str, Any]]:
    payload: list[dict[str, Any]] = []
    for ch in chapters:
        start = int(ch.get("start_seconds", 0))
        end_val = ch.get("end_seconds")
        end = int(end_val) if end_val is not None else start + 5
        payload.append(
            {
                "title": str(ch.get("title", "")).strip() or "Section",
                "start": start,
                "end": max(end, start + 1),
            }
        )
    return payload


def chapters_from_bunny(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, list):
        return []
    chapters: list[dict[str, Any]] = []
    for ch in raw:
        if not isinstance(ch, dict):
            continue
        chapters.append(
            {
                "title": str(ch.get("title", "")).strip() or "Section",
                "start_seconds": int(ch.get("start", 0)),
                "end_seconds": int(ch["end"]) if ch.get("end") is not None else None,
            }
        )
    return chapters


def moments_from_bunny(raw: Any) -> list[str]:
    if not isinstance(raw, list):
        return []
    labels: list[str] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        label = str(item.get("label", "")).strip()
        if label:
            labels.append(label)
    return labels


def moments_to_bunny(
    takeaways: list[str],
    *,
    chapters: Optional[list[dict]] = None,
    duration_seconds: Optional[int] = None,
) -> list[dict[str, Any]]:
    cleaned = [str(item).strip() for item in takeaways if str(item).strip()]
    if not cleaned:
        return []
    moments: list[dict[str, Any]] = []
    chapter_starts = [
        int(ch.get("start_seconds", 0))
        for ch in (chapters or [])
        if isinstance(ch, dict)
    ]
    span = max(int(duration_seconds or 0), 1)
    for index, label in enumerate(cleaned):
        if index < len(chapter_starts):
            timestamp = chapter_starts[index]
        else:
            timestamp = min(index * 30, max(span - 1, 0))
        moments.append({"label": label, "timestamp": max(timestamp, 0)})
    return moments


def set_video_thumbnail(video_id: str, file_bytes: bytes) -> str:
    _require_bunny()
    library_id = _bunny_library_id()
    path = f"/library/{library_id}/videos/{video_id}/thumbnail"
    req = Request(_api_url(path), method="POST", data=file_bytes)
    req.add_header("AccessKey", _bunny_api_key())
    req.add_header("Content-Type", "application/octet-stream")
    try:
        with urlopen(req, timeout=60) as response:
            response.read()
    except HTTPError as exc:
        _raise_bunny_http_error(exc)
    except URLError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Video service unreachable: {exc.reason}",
        ) from exc

    video = get_video(video_id)
    return build_thumbnail_url(video_id, video.get("thumbnailFileName")) or ""


def get_video_statistics(video_id: str) -> BunnyVideoStatistics:
    """Fetch Bunny video statistics, cached in Redis for REDIS_CACHE_TTL_SECONDS."""
    cache_key = f"{_BUNNY_CACHE_PREFIX}:stats:{video_id}"
    cached = _cache_get(cache_key)
    if cached is not None:
        return BunnyVideoStatistics(
            views=cached.get("views", 0),
            total_watch_time=cached.get("total_watch_time", 0),
            average_watch_time=cached.get("average_watch_time", 0),
        )

    library_id = _bunny_library_id()
    result = _bunny_request(f"/library/{library_id}/statistics?videoGuid={video_id}")
    if isinstance(result, list) and result:
        row = result[0] if isinstance(result[0], dict) else {}
    elif isinstance(result, dict):
        row = result
    else:
        row = {}
    views = int(row.get("views") or row.get("Views") or 0)
    total_watch = int(row.get("totalWatchTime") or row.get("TotalWatchTime") or 0)
    average_watch = int(row.get("averageWatchTime") or row.get("AverageWatchTime") or 0)
    # Fallback: get_video is already cached so this is free on second call
    if not views and not total_watch:
        video = get_video(video_id)
        views = int(video.get("views") or 0)
        total_watch = int(video.get("totalWatchTime") or 0)
        average_watch = int(video.get("averageWatchTime") or 0)

    stats_dict = {"views": views, "total_watch_time": total_watch, "average_watch_time": average_watch}
    _cache_set(cache_key, stats_dict, settings.REDIS_CACHE_TTL_SECONDS)
    return BunnyVideoStatistics(
        views=views,
        total_watch_time=total_watch,
        average_watch_time=average_watch,
    )


def create_direct_upload(title: str, max_duration_seconds: int = 21600) -> BunnyDirectUpload:
    del max_duration_seconds  # Bunny enforces limits in the library settings.
    library_id = _bunny_library_id()
    video_title = (title or "").strip() or "Untitled video"
    result = _bunny_request(
        f"/library/{library_id}/videos",
        method="POST",
        payload={"title": video_title},
    )
    video_id = result.get("guid")
    if not video_id:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Video upload session could not be created.",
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


def get_asset_details(video_id: str, *, bypass_cache: bool = False) -> BunnyAssetDetails:
    """Build full asset details from cached get_video() — no extra API call."""
    result = get_video(video_id, bypass_cache=bypass_cache)
    status_value = map_bunny_video_status(result.get("status"))
    duration = result.get("length")
    height = result.get("height")
    duration_seconds = int(duration) if isinstance(duration, (int, float)) else None
    max_height = int(height) if isinstance(height, (int, float)) else None
    encode_progress = result.get("encodeProgress")
    return BunnyAssetDetails(
        video_id=video_id,
        status=status_value,
        duration_seconds=duration_seconds,
        max_height=max_height,
        playback_hls_url=_playback_hls_url(video_id),
        thumbnail_url=build_thumbnail_url(video_id, result.get("thumbnailFileName")),
        encode_progress=int(encode_progress) if isinstance(encode_progress, (int, float)) else None,
        views=int(result.get("views") or 0),
        total_watch_time=int(result.get("totalWatchTime") or 0),
        average_watch_time=int(result.get("averageWatchTime") or 0),
    )


def invalidate_video_cache(video_id: str) -> None:
    """Bust both cache entries for a video (call after upload/update)."""
    client = get_redis()
    if not client:
        return
    try:
        client.delete(
            f"{_BUNNY_CACHE_PREFIX}:video:{video_id}",
            f"{_BUNNY_CACHE_PREFIX}:stats:{video_id}",
        )
        logger.debug("Bunny cache invalidated for video %s", video_id)
    except Exception as exc:
        logger.debug("Bunny cache invalidation failed for %s: %s", video_id, exc)


def sync_lesson_chapters(video_id: str, chapters: list[dict]) -> None:
    """Push chapter markers to Bunny Stream."""
    if not settings.bunny_stream_enabled:
        return
    update_video(video_id, chapters=chapters_to_bunny(chapters))


def sync_lesson_moments(
    video_id: str,
    takeaways: list[str],
    *,
    chapters: Optional[list[dict]] = None,
    duration_seconds: Optional[int] = None,
) -> None:
    """Push highlight moments to Bunny Stream."""
    if not settings.bunny_stream_enabled:
        return
    update_video(
        video_id,
        moments=moments_to_bunny(
            takeaways,
            chapters=chapters,
            duration_seconds=duration_seconds,
        ),
    )


def sync_lesson_captions(video_id: str, srclang: str, content: bytes, filename: str) -> None:
    """Upload VTT/SRT caption track to Bunny Stream."""
    _require_bunny()
    library_id = _bunny_library_id()
    path = f"/library/{library_id}/videos/{video_id}/captions/{srclang}"
    req = Request(_api_url(path), method="PUT", data=content)
    req.add_header("AccessKey", _bunny_api_key())
    req.add_header("Content-Type", "text/vtt")
    try:
        with urlopen(req, timeout=60) as response:
            response.read()
    except HTTPError as exc:
        _raise_bunny_http_error(exc)


def ping_bunny_stream() -> str:
    """Lightweight Bunny Stream auth probe for health checks."""
    if not settings.bunny_stream_enabled:
        return "disabled"
    library_id = _bunny_library_id()
    api_key = _bunny_api_key()
    if not library_id or not api_key:
        return "misconfigured"
    req = Request(
        _api_url(f"/library/{library_id}/videos?page=1&itemsPerPage=1"),
        method="GET",
    )
    req.add_header("AccessKey", api_key)
    req.add_header("Accept", "application/json")
    try:
        with urlopen(req, timeout=10) as response:
            response.read()
        return "ok"
    except HTTPError as exc:
        if exc.code == 401:
            return "auth_failed"
        return "error"
    except URLError:
        return "error"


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
