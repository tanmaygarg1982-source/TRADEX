"""Fetch and cache adjusted Yahoo daily OHLCV for resumable training."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import time

import pandas as pd
import yfinance as yf

from .train import CACHE_DIR
from ..services.market import STOCKS

COLUMNS = ["Open", "High", "Low", "Close", "Volume"]


def save(symbol, frame):
    frame = frame[COLUMNS].replace([float("inf"), float("-inf")], float("nan")).dropna().sort_index()
    frame = frame[(frame[["Open", "High", "Low", "Close"]] > 0).all(axis=1)].tail(1565)
    if len(frame) < 1260:
        return False
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    stem = symbol.replace("^", "IDX_").replace(".", "_")
    csv = CACHE_DIR / (stem + ".csv")
    csv.write_text(frame.to_csv(), encoding="utf-8")
    meta = {"symbol": symbol, "provider": "Yahoo Finance", "adjusted": True, "rows": len(frame),
            "retrieved_at": datetime.now(timezone.utc).isoformat(), "sha256": hashlib.sha256(csv.read_bytes()).hexdigest()}
    (CACHE_DIR / (stem + ".json")).write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--symbols", nargs="+", choices=STOCKS, default=STOCKS)
    parser.add_argument("--retries", type=int, default=2)
    args = parser.parse_args()
    if not 0 <= args.retries <= 5:
        parser.error("retries must be between 0 and 5")
    pending = list(args.symbols)
    for attempt in range(args.retries+1):
        if attempt:
            time.sleep(30*attempt)
        if not pending:
            break
        data = yf.download(pending, period="10y", interval="1d", auto_adjust=True, group_by="ticker",
                           threads=4, progress=False, timeout=12, ignore_tz=True, multi_level_index=True)
        failed = []
        for symbol in pending:
            try:
                frame = data[symbol] if symbol in data.columns.get_level_values(0) else data.xs(symbol, axis=1, level="Ticker")
                if not save(symbol, frame):
                    failed.append(symbol)
                else:
                    print(symbol, "cached", flush=True)
            except (KeyError, ValueError, TypeError):
                failed.append(symbol)
        pending = failed
        print("Pending:", ", ".join(pending) or "none", flush=True)
    if pending:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

