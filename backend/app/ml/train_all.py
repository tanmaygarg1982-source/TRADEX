"""Train symbol-specific models with bounded concurrency and resumable results."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

from .train import MODEL_DIR
from ..services.market import STOCKS

DEMO_DIR = Path(__file__).resolve().parent / "demo_artifacts"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--epochs", type=int, default=5)
    parser.add_argument("--workers", type=int, default=2)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--cached", action="store_true", help="Use the Yahoo cache created by app.ml.fetch")
    parser.add_argument("--symbols", nargs="+", choices=STOCKS, default=STOCKS)
    args = parser.parse_args()
    if not 1 <= args.workers <= 4 or not 1 <= args.epochs <= 200:
        parser.error("Use 1–4 workers and 1–200 epochs.")
    # Preserve the bundled synthetic model before replacing it with market data.
    synthetic = MODEL_DIR / "RELIANCE_NS"
    if (synthetic / "metadata.json").exists() and not (DEMO_DIR / "RELIANCE_NS").exists():
        if json.loads((synthetic / "metadata.json").read_text(encoding="utf-8"))["source"] == "Demo data":
            shutil.copytree(synthetic, DEMO_DIR / "RELIANCE_NS")
    env = {**os.environ, "TF_NUM_INTRAOP_THREADS": "2", "TF_NUM_INTEROP_THREADS": "2",
           "OMP_NUM_THREADS": "2", "TF_CPP_MIN_LOG_LEVEL": "2"}

    def run(symbol):
        meta = MODEL_DIR / symbol.replace("^", "IDX_").replace(".", "_") / "metadata.json"
        if meta.exists() and not args.force:
            if json.loads(meta.read_text(encoding="utf-8")).get("source") == "Yahoo Finance":
                return symbol, "already trained"
        try:
            command = [sys.executable, "-m", "app.ml.train", "--symbol", symbol, "--epochs", str(args.epochs)]
            if args.cached:
                command.append("--cached")
            result = subprocess.run(command, capture_output=True, text=True,
                                    env=env, timeout=300)
            if result.returncode == 0:
                return symbol, "trained"
            return symbol, "failed: " + (result.stderr or result.stdout)[-250:].replace("\n", " ")
        except subprocess.TimeoutExpired:
            return symbol, "timed out"

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = [pool.submit(run, symbol) for symbol in args.symbols]
        failures = []
        for future in as_completed(futures):
            symbol, status = future.result()
            print(symbol, status, flush=True)
            if status not in ("trained", "already trained"):
                failures.append(symbol)
    print("Untrained symbols:", ", ".join(failures) or "none", flush=True)
    if failures:
        sys.exit(1)


if __name__ == "__main__":
    main()

