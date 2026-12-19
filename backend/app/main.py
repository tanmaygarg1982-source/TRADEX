"""FastAPI application entry point."""
from contextlib import asynccontextmanager
import asyncio
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from . import storage

from .api.router import VERSION, router
from .config import get_settings
from .ml.registry import register_models

settings = get_settings()


@asynccontextmanager
async def lifespan(_app):
    if not settings.storage_url:
        await asyncio.to_thread(register_models)
    yield


app = FastAPI(
    title="TRADEX API", version=VERSION,
    description="Indian market research and educational analytics API.",
    redoc_url="/redoc", lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware, allow_origins=settings.allowed_origins,
    allow_credentials=True, allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def persistent_storage(request: Request, call_next):
    if settings.storage_url and request.url.path.startswith("/api/") and request.url.path not in {
        "/api/health", "/api/storage-key"
    }:
        return await storage.handle(request, call_next)
    return await call_next(request)


@app.get("/api/storage-key", include_in_schema=False)
def storage_key():
    if not settings.storage_url:
        raise HTTPException(404, "Not found.")
    return {"public_key": storage.public_key()}


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


app.include_router(router)

# A production image serves the built interface and API on the same origin.
frontend = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if (frontend / "index.html").is_file():
    if (frontend / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=frontend / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def frontend_page(path: str):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "Endpoint not found.")
        candidate = (frontend / path).resolve()
        if not candidate.is_relative_to(frontend.resolve()):
            raise HTTPException(404, "File not found.")
        if candidate.is_file():
            return FileResponse(candidate)
        if path.startswith("assets/"):
            raise HTTPException(404, "File not found.")
        return FileResponse(frontend / "index.html", headers={"Cache-Control": "no-cache"})
