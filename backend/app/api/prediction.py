"""Forecast endpoint for saved, evaluated models."""
from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from ..dependencies import DB
from ..models import ModelRun
from ..ml.predict import predict

router = APIRouter(tags=["Machine learning"])


@router.get("/models")
def model_runs(db: DB):
    rows = db.scalars(select(ModelRun).order_by(ModelRun.trained_at.desc())).all()
    return [{"symbol": row.symbol, "model_type": row.model_type, "mae": row.mae,
             "rmse": row.rmse, "directional_accuracy": row.directional_accuracy,
             "trained_at": row.trained_at} for row in rows]


@router.get("/predict/{symbol}")
def prediction(symbol: str, demo: bool = False):
    try:
        return predict(symbol, demo)
    except FileNotFoundError as exc:
        raise HTTPException(503, str(exc)) from None
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None

