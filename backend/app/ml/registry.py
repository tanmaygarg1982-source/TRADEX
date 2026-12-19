"""Register bundled or newly trained model artifacts in the local database."""
from datetime import datetime
import json
import logging
from pathlib import Path

from sqlalchemy import inspect, select
from sqlalchemy.exc import SQLAlchemyError

from ..database import get_engine, get_session_factory
from ..models import ModelRun

ROOT = Path(__file__).resolve().parent
log = logging.getLogger(__name__)


def register_models() -> int:
    count = 0
    try:
        if not inspect(get_engine()).has_table("model_runs"):
            return 0
        with get_session_factory()() as db:
            for path in sorted([*(ROOT / "artifacts").glob("*/metadata.json"),
                                *(ROOT / "demo_artifacts").glob("*/metadata.json")]):
                meta = json.loads(path.read_text(encoding="utf-8"))
                trained = datetime.fromisoformat(meta["trained_at"])
                location = path.parent.relative_to(ROOT).as_posix()
                exists = db.scalar(select(ModelRun.id).where(ModelRun.artifact_path == location,
                                                             ModelRun.trained_at == trained))
                if exists:
                    continue
                metrics = meta["metrics"]
                db.add(ModelRun(symbol=meta["symbol"], model_type="LSTM+XGBoost", artifact_path=location,
                                mae=metrics["mae"], rmse=metrics["rmse"],
                                directional_accuracy=metrics["directional_accuracy"], trained_at=trained))
                count += 1
            db.commit()
    except (SQLAlchemyError, OSError, ValueError, KeyError):
        log.exception("Model registration was unavailable.")
        return 0
    return count


if __name__ == "__main__":
    print("Registered", register_models(), "model runs.")

