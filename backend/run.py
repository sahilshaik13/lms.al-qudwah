#!/usr/bin/env python3

import logging

import os

import sys



import uvicorn



logging.basicConfig(

    level=logging.INFO,

    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",

    datefmt="%H:%M:%S",

)

# Ensure REST request lines appear in this terminal

logging.getLogger("lms.rest").setLevel(logging.INFO)

logging.getLogger("uvicorn.access").setLevel(logging.INFO)



if __name__ == "__main__":

    # Uvicorn --reload on Windows leaves zombie listeners on :8000 when terminals

    # are closed without stopping the process. Default to a single process on Windows.

    use_reload = os.getenv("UVICORN_RELOAD", "").lower() in ("1", "true", "yes")

    if sys.platform == "win32" and os.getenv("UVICORN_RELOAD") is None:

        use_reload = False



    print("===========================================")

    print("  LMS REST API (browser traffic -> :8000)")

    print("===========================================")

    print("  All requests handled directly — watch [lms.rest] logs")

    if use_reload:

        print("  Auto-reload: ON (UVICORN_RELOAD)")

    else:

        print("  Auto-reload: OFF — restart run.py after code changes")

        if sys.platform == "win32":

            print("  (set UVICORN_RELOAD=true to enable reload on Windows)")

    print("===========================================")

    uvicorn.run(

        "app.main:app",

        host="0.0.0.0",

        port=8000,

        reload=use_reload,

        log_level="info",

        access_log=True,

    )


