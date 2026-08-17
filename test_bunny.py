import sys
import io
import json
from urllib.error import HTTPError
from fastapi import HTTPException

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
    detail = _parse_bunny_error(exc.read().decode("utf-8", errors="ignore"))
    if exc.code == 401:
        raise HTTPException(
            status_code=503,
            detail=(
                "Bunny Stream authentication failed. Use the library-specific API key from "
                "Stream → Your Library → API (AccessKey header), not your main Bunny account key."
            ),
        ) from exc
    if exc.code == 404 or "not found" in detail.lower():
        raise HTTPException(
            status_code=404,
            detail="Video not found. It may have been deleted or the upload did not finish.",
        ) from exc
    raise HTTPException(
        status_code=502,
        detail=f"Video service error: {detail or exc.reason}",
    ) from exc

# Simulate Bunny Stream 401 Error with the exact JSON from the PDF
msg = b'{"Success":false,"Message":"Authentication has been denied for this request.","StatusCode":401}'
exc = HTTPError("https://video.bunnycdn.com", 401, "Unauthorized", {}, io.BytesIO(msg))

try:
    _raise_bunny_http_error(exc)
except HTTPException as e:
    print(f"Status: {e.status_code}")
    print(f"Detail: {e.detail}")

