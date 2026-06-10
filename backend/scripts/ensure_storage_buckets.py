#!/usr/bin/env python3
"""Create missing Supabase Storage buckets used by the LMS backend."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.core.supabase import get_supabase_admin  # noqa: E402

BUCKETS = [
    {
        "id": "lesson-resources",
        "public": True,
        "file_size_limit": 52_428_800,  # 50 MB
        "allowed_mime_types": [
            "application/pdf",
            "application/zip",
            "application/x-zip-compressed",
            "text/plain",
            "text/markdown",
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "application/vnd.ms-powerpoint",
            "application/octet-stream",
        ],
    },
    {
        "id": "analytics",
        "public": False,
        "file_size_limit": 1_048_576,
        "allowed_mime_types": ["application/json"],
    },
    {
        "id": "certificates",
        "public": True,
        "file_size_limit": 10_485_760,
        "allowed_mime_types": ["application/pdf", "image/png"],
    },
]


def main() -> int:
    client = get_supabase_admin()
    storage = client.storage

    for spec in BUCKETS:
        bucket_id = spec["id"]
        options = {
            "public": spec["public"],
            "file_size_limit": spec["file_size_limit"],
            "allowed_mime_types": spec["allowed_mime_types"],
        }
        try:
            storage.create_bucket(bucket_id, options=options)
            print(f"Created bucket: {bucket_id}")
        except Exception as exc:
            message = str(exc).lower()
            if "already exists" in message or "duplicate" in message:
                print(f"Bucket already exists: {bucket_id}")
            else:
                print(f"Failed to create {bucket_id}: {exc}", file=sys.stderr)
                return 1

    print("Storage buckets ready.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
