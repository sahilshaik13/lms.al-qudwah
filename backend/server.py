"""Supervisor entrypoint shim.

The platform supervisor launches `uvicorn server:app` from /app/backend.
The real FastAPI application lives in app.main, so we re-export it here.
"""
from app.main import app  # noqa: F401
