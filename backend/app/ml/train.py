"""Train a causal LSTM return regressor and XGBoost direction classifier."""
import argparse
import hashlib
import json
import os
from pathlib import Path

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
os.environ.setdefault("TF_NUM_INTRAOP_THREADS", "2")
os.environ.setdefault("TF_NUM_INTEROP_THREADS", "2")
os.environ.setdefault("OMP_NUM_THREADS", "2")

import numpy as np
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

from .features import FEATURES, WINDOW, features
from ..services.market import history, validate_symbol

MODEL_DIR = Path(__file__).resolve().parent / "artifacts"
CACHE_DIR = Path(__file__).resolve().parents[2] / ".cache" / "market"


def train(symbol: str, demo: bool, epochs: int, output: Path = MODEL_DIR, cached: bool = False) -> dict:
    import tensorflow as tf
    tf.keras.utils.set_random_seed(42)
    symbol = validate_symbol(symbol)
    if cached:
        if demo:
            raise ValueError("Choose either cached Yahoo data or demo data.")
        import pandas as pd
        stem = symbol.replace("^", "IDX_").replace(".", "_")
        csv = CACHE_DIR / (stem + ".csv")
        provenance = json.loads((CACHE_DIR / (stem + ".json")).read_text(encoding="utf-8"))
        if (provenance.get("provider") != "Yahoo Finance" or provenance.get("symbol") != symbol
                or hashlib.sha256(csv.read_bytes()).hexdigest() != provenance["sha256"]):
            raise ValueError("Cached data provenance or checksum does not match.")
        frame = pd.read_csv(csv, index_col=0)
        frame.index = pd.to_datetime(frame.index, utc=True)
        source = "Yahoo Finance"
    else:
        frame, source = history(symbol, "5Y", demo, wait=45)
    if not demo and source != "Yahoo Finance":
        raise RuntimeError("Yahoo data unavailable. Use --demo to explicitly train on synthetic data.")
    if len(frame) < 1260:
        raise ValueError("At least five years of daily observations are required.")
    f = features(frame)
    close = frame.Close.reindex(f.index)
    target = np.log(close.shift(-1) / close)
    values = f[FEATURES].to_numpy(dtype="float32")
    indices = np.arange(WINDOW-1, len(f)-1)
    if len(indices) < 300:
        raise ValueError("At least 300 usable daily observations are required.")
    x = np.stack([values[i-WINDOW+1:i+1] for i in indices])
    y = target.iloc[indices].to_numpy(dtype="float32")
    n = len(y)
    a, b = int(n*.70), int(n*.85)
    # Fit preprocessing only on the training interval.
    scaler = StandardScaler().fit(x[:a].reshape(-1, len(FEATURES)))
    x = scaler.transform(x.reshape(-1, len(FEATURES))).reshape(x.shape).astype("float32")
    target_mean, target_scale = float(y[:a].mean()), float(y[:a].std()) or 1.0
    scaled_y = (y-target_mean)/target_scale
    model = tf.keras.Sequential([
        tf.keras.layers.Input((WINDOW, len(FEATURES))),
        tf.keras.layers.LSTM(32), tf.keras.layers.Dropout(.15),
        tf.keras.layers.Dense(16, activation="relu"), tf.keras.layers.Dense(1),
    ])
    model.compile(optimizer="adam", loss="mse")
    model.fit(x[:a], scaled_y[:a], validation_data=(x[a:b], scaled_y[a:b]), epochs=epochs, batch_size=32,
              callbacks=[tf.keras.callbacks.EarlyStopping(patience=3, restore_best_weights=True)],
              verbose=0)
    classifier = XGBClassifier(n_estimators=100, max_depth=3, learning_rate=.04,
                               subsample=.85, colsample_bytree=.85, eval_metric="logloss",
                               random_state=42, n_jobs=2)
    classifier.fit(x[:a, -1, :], (y[:a] > 0).astype(int))
    pred = model(x[b:], training=False).numpy().reshape(-1)*target_scale + target_mean
    prob = classifier.predict_proba(x[b:, -1, :])[:, 1]
    previous = close.iloc[indices[b:]].to_numpy()
    actual = previous * np.exp(y[b:])
    predicted = previous * np.exp(pred)
    error = predicted-actual
    metrics = {
        "mae": float(np.mean(np.abs(error))), "rmse": float(np.sqrt(np.mean(error**2))),
        "directional_accuracy": float(np.mean((prob >= .5) == (y[b:] > 0))),
        "naive_mae": float(np.mean(np.abs(previous-actual))),
        "naive_rmse": float(np.sqrt(np.mean((previous-actual)**2))),
        "residual_log_std": float(np.std(y[a:b]-(model(x[a:b], training=False).numpy().reshape(-1)*target_scale + target_mean))),
    }
    metadata = {
        "symbol": symbol, "source": source, "window": WINDOW, "features": FEATURES,
        "scaler_mean": scaler.mean_.tolist(), "scaler_scale": scaler.scale_.tolist(),
        "target_mean": target_mean, "target_scale": target_scale,
        "metrics": metrics, "importance": dict(zip(FEATURES, classifier.feature_importances_.tolist())),
        "backtest": [{"time": int(f.index[i+1].timestamp()), "actual": float(v), "predicted": float(p)}
                     for i, v, p in zip(indices[b:], actual, predicted)],
        "trained_at": __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat(),
    }
    folder = output / symbol.replace("^", "IDX_").replace(".", "_")
    folder.mkdir(parents=True, exist_ok=True)
    model.save(folder / "lstm.keras")
    recurrent = next(layer for layer in model.layers if isinstance(layer, tf.keras.layers.LSTM))
    dense = [layer for layer in model.layers if isinstance(layer, tf.keras.layers.Dense)]
    kernel, recurrent_kernel, bias = recurrent.get_weights()
    hidden_kernel, hidden_bias = dense[0].get_weights()
    output_kernel, output_bias = dense[1].get_weights()
    np.savez_compressed(folder / "inference.npz", kernel=kernel, recurrent=recurrent_kernel, bias=bias,
                        dense=hidden_kernel, dense_bias=hidden_bias, output=output_kernel, output_bias=output_bias)
    classifier.save_model(folder / "direction.json")
    (folder / "metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    return metrics


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--symbol", default="RELIANCE.NS")
    parser.add_argument("--demo", action="store_true", help="Train on reproducible synthetic OHLCV")
    parser.add_argument("--cached", action="store_true", help="Use verified Yahoo CSVs from app.ml.fetch")
    parser.add_argument("--epochs", type=int, default=12)
    parser.add_argument("--output", type=Path, default=None)
    args = parser.parse_args()
    if not 1 <= args.epochs <= 200:
        parser.error("epochs must be between 1 and 200")
    output = args.output or (Path(__file__).resolve().parent / "demo_artifacts" if args.demo else MODEL_DIR)
    print(json.dumps(train(args.symbol.upper(), args.demo, args.epochs, output, args.cached), indent=2))


if __name__ == "__main__":
    main()

