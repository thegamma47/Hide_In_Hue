from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import get_settings
from .db import init_db
from .routers import admin, auth, messages, tools, users


def warm_up() -> None:
    """Compile the stealth mode's trellis coder now, not on the first user's request."""
    import numpy as np

    from hideinhue.modes import stc

    stc.embed(np.zeros(8, np.uint8), np.ones(8), np.zeros(4, np.uint8), 2)
    stc.extract(np.zeros(8, np.uint8), 4, 2)


# The app's own files only. 'wasm-unsafe-eval' lets the browser engine compile its
# Argon2 WebAssembly; it does not allow eval() of JavaScript.
CSP = "; ".join(
    [
        "default-src 'self'",
        "script-src 'self' 'wasm-unsafe-eval'",
        "worker-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' blob: data:",
        "font-src 'self' data:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ]
)


def create_app(static_dir: str | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        init_db()
        if get_settings().server_side_hiding:
            warm_up()
        yield

    app = FastAPI(title="HideInHue API", version="0.3.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=get_settings().cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Content-Type"],
    )

    @app.middleware("http")
    async def security_headers(request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("Content-Security-Policy", CSP)
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        if get_settings().cookie_secure:
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        if request.url.path.startswith("/api/"):
            response.headers.setdefault("Cache-Control", "no-store")
        return response

    for r in (auth.router, users.router, messages.router, tools.router, admin.router):
        app.include_router(r)

    @app.get("/api/health")
    def health():
        return {"ok": True}

    # Serve the built React app, if present, so one container runs everything.
    if static_dir and Path(static_dir).is_dir():
        app.mount("/assets", StaticFiles(directory=Path(static_dir) / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str):
            file = Path(static_dir) / path
            if path and file.is_file() and Path(static_dir).resolve() in file.resolve().parents:
                return FileResponse(file)
            return FileResponse(Path(static_dir) / "index.html")

    return app


import os  # noqa: E402

app = create_app(os.environ.get("HIH_STATIC_DIR"))
