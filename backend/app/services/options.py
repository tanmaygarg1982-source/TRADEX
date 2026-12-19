"""Illustrative option-chain layout. Values are synthetic, never exchange quotes."""
import hashlib
import numpy as np
from .market import quote


def sample_chain(symbol: str) -> dict:
    q = quote(symbol, demo=True)
    spot = q["price"]
    step = max(1, round(spot * .01))
    center = round(spot / step) * step
    rng = np.random.default_rng(int(hashlib.sha256(symbol.encode()).hexdigest()[:8], 16))
    rows = []
    for i in range(-5, 6):
        rows.append({"strike": center+i*step, "call_oi": int(rng.integers(5000, 85000)),
                     "put_oi": int(rng.integers(5000, 85000))})
    return {"symbol": symbol, "spot": spot, "source": "Demo data", "rows": rows}

