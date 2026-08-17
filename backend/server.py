"""Uvicorn entrypoint shim.

Allows `uvicorn server:app` from the backend directory.
The real FastAPI application lives in app.main, so we re-export it here.
"""
from app.main import app  # noqa: F401
