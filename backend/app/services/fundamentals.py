"""Optional company fundamentals, with a bounded provider wait."""
from concurrent.futures import ThreadPoolExecutor
import math
import threading

from cachetools import TTLCache, cached
import yfinance as yf

_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="yahoo-info")
_cache = TTLCache(maxsize=64, ttl=300)
_lock = threading.RLock()


@cached(_cache, lock=_lock)
def get_fundamentals(symbol: str, demo: bool = False) -> dict:
    values = {"market_cap": None, "pe": None, "eps": None, "dividend_yield": None}
    if demo or symbol.startswith("^"):
        return {**values, "source": "Unavailable"}
    future = _pool.submit(lambda: yf.Ticker(symbol).get_info())
    try:
        info = future.result(timeout=4)
        for key, name in {"market_cap": "marketCap", "pe": "trailingPE",
                          "eps": "trailingEps", "dividend_yield": "dividendYield"}.items():
            value = info.get(name)
            if isinstance(value, (int, float)) and math.isfinite(value):
                values[key] = value
    except Exception:
        future.cancel()
    return {**values, "source": "Yahoo Finance" if any(v is not None for v in values.values()) else "Unavailable"}
