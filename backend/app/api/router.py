"""API router for the initial service foundation."""
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import inspect, text
from sqlalchemy.exc import SQLAlchemyError

from ..dependencies import DB
from ..schemas import HealthResponse
from . import auth, market, news, prediction, workspace

router = APIRouter(prefix="/api")
VERSION = "1.0.0"
for module in (market, news, prediction, auth, workspace):
    router.include_router(module.router)


@router.get("/health", response_model=HealthResponse, tags=["System"])
def health(db: DB) -> HealthResponse:
    try:
        db.execute(text("SELECT 1"))
        inspector = inspect(db.connection())
        if not all(inspector.has_table(table) for table in ("users", "daily_entries")):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database migrations have not been applied.",
            )
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is unavailable.",
        ) from None
    return HealthResponse(
        status="ok", service="TRADEX API", version=VERSION,
        database="connected", timestamp=datetime.now(timezone.utc),
    )
