"""Load saved models and explain next-session estimates."""
from functools import lru_cache
import json
import os
from pathlib import Path

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
os.environ.setdefault("TF_NUM_INTRAOP_THREADS", "2")
os.environ.setdefault("TF_NUM_INTEROP_THREADS", "2")

import numpy as np

from .features import FEATURES, WINDOW, features
from .train import MODEL_DIR
from ..services.market import history, validate_symbol


@lru_cache(maxsize=8)
def load_model(symbol: str, demo_reference: bool = False):
    root = Path(__file__).resolve().parent / "demo_artifacts" if demo_reference else MODEL_DIR
    folder = root / symbol.replace("^", "IDX_").replace(".", "_")
    if not (folder / "metadata.json").exists():
        return None
    import tensorflow as tf
    from xgboost import XGBClassifier
    meta = json.loads((folder / "metadata.json").read_text(encoding="utf-8"))
    if meta["features"] != FEATURES or meta["window"] != WINDOW:
        raise ValueError("Model feature version mismatch.")
    lstm = tf.keras.models.load_model(folder / "lstm.keras", compile=False)
    xgb = XGBClassifier()
    xgb.load_model(folder / "direction.json")
    return meta, lstm, xgb


def predict(symbol: str, demo: bool = False) -> dict:
    symbol = validate_symbol(symbol)
    reference = "RELIANCE.NS" if demo else symbol
    bundle = load_model(reference, True) if demo else load_model(reference)
    if bundle is None or (not demo and bundle[0]["source"] == "Demo data"):
        reference = "TCS.NS"
        bundle = load_model(reference)
    if bundle is None:
        reference = "RELIANCE.NS"
        bundle = load_model(reference, True) or load_model(reference)
    if bundle is None:
        raise FileNotFoundError("Train a model with python -m app.ml.train first.")
    meta, lstm, xgb = bundle
    frame, source = history(symbol, "5Y", demo)
    f = features(frame)
    if len(f) < WINDOW:
        raise ValueError("Not enough observations for prediction.")
    raw = f[FEATURES].tail(WINDOW).to_numpy(dtype="float32")
    scaled = ((raw-np.array(meta["scaler_mean"]))/np.array(meta["scaler_scale"])).astype("float32")
    expected_return = float(lstm(scaled[None, :, :], training=False).numpy().reshape(-1)[0])
    expected_return = expected_return * meta.get("target_scale", 1.0) + meta.get("target_mean", 0.0)
    bullish = float(xgb.predict_proba(scaled[-1:, :])[0, 1])
    close = float(frame.Close.iloc[-1])
    estimate = close * float(np.exp(np.clip(expected_return, -.2, .2)))
    sigma = meta["metrics"]["residual_log_std"]
    return {
        "symbol": symbol, "model_symbol": reference, "training_source": meta["source"],
        "source": source, "last_close": close, "predicted_close": estimate,
        "range_low": estimate*float(np.exp(-1.96*sigma)),
        "range_high": estimate*float(np.exp(1.96*sigma)),
        "bullish_probability": bullish, "bearish_probability": 1-bullish,
        "confidence": max(bullish, 1-bullish), "metrics": meta["metrics"],
        "importance": meta["importance"], "backtest": meta["backtest"],
        "trained_at": meta["trained_at"],
        "explanation": "The LSTM estimates the next session's log return from 30 sessions of technical features. "
                       "XGBoost estimates direction. The range uses held-out residual dispersion and is not a guarantee.",
    }

