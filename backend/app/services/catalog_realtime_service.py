"""Push catalog refresh hints to open browsers (bypasses courses RLS on draft→published UPDATE)."""

import logging
from uuid import UUID

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

CATALOG_BROADCAST_TOPIC = "catalog:public"
CATALOG_BROADCAST_EVENT = "updated"


def broadcast_catalog_updated(course_id: UUID | None = None) -> None:
    """Tell subscribed catalog pages to refetch published courses."""
    if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_KEY:
        return

    url = f"{settings.SUPABASE_URL.rstrip('/')}/realtime/v1/api/broadcast"
    payload = {
        "messages": [
            {
                "topic": CATALOG_BROADCAST_TOPIC,
                "event": CATALOG_BROADCAST_EVENT,
                "payload": {"course_id": str(course_id)} if course_id else {},
            }
        ]
    }
    headers = {
        "apikey": settings.SUPABASE_SERVICE_KEY,
        "Authorization": f"Bearer {settings.SUPABASE_SERVICE_KEY}",
        "Content-Type": "application/json",
    }

    try:
        with httpx.Client(timeout=5.0) as client:
            response = client.post(url, json=payload, headers=headers)
            if response.status_code >= 400:
                logger.warning(
                    "Catalog broadcast failed (%s): %s",
                    response.status_code,
                    response.text[:200],
                )
    except Exception as exc:
        logger.warning("Catalog broadcast error: %s", exc)
