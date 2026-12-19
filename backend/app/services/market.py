"""Cached Yahoo market data with deterministic, explicitly labelled offline samples."""
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeout
from datetime import datetime, timedelta, timezone
from functools import lru_cache
import hashlib
import logging
import threading
import time

import numpy as np
import pandas as pd
import yfinance as yf
from cachetools import TTLCache

log = logging.getLogger(__name__)
SYMBOLS = {
    "^NSEI": ("NIFTY 50", "Index", 22500), "^BSESN": ("SENSEX", "Index", 74000),
    "^NSEBANK": ("BANK NIFTY", "Index", 48000), "^INDIAVIX": ("India VIX", "Index", 15),
    "RELIANCE.NS": ("Reliance Industries", "Energy", 2900),
    "TCS.NS": ("Tata Consultancy Services", "IT", 3900),
    "HDFCBANK.NS": ("HDFC Bank", "Banking", 1650),
    "INFY.NS": ("Infosys", "IT", 1700),
    "ICICIBANK.NS": ("ICICI Bank", "Banking", 1200),
    "ITC.NS": ("ITC", "Consumer", 440),
    "SBIN.NS": ("State Bank of India", "Banking", 820),
    "BHARTIARTL.NS": ("Bharti Airtel", "Telecom", 1550),
    "LT.NS": ("Larsen & Toubro", "Industrials", 3500),
    "TMPV.NS": ("Tata Motors Passenger Vehicles", "Auto", 950),
    "HINDUNILVR.NS": ("Hindustan Unilever", "Consumer", 2450),
    "AXISBANK.NS": ("Axis Bank", "Banking", 1150),
    "KOTAKBANK.NS": ("Kotak Mahindra Bank", "Banking", 1750),
    "WIPRO.NS": ("Wipro", "IT", 480),
    "HCLTECH.NS": ("HCL Technologies", "IT", 1550),
    "MARUTI.NS": ("Maruti Suzuki", "Auto", 12500),
    "TITAN.NS": ("Titan", "Consumer", 3300),
    "SUNPHARMA.NS": ("Sun Pharma", "Pharma", 1650),
    "NTPC.NS": ("NTPC", "Energy", 360),
    "POWERGRID.NS": ("Power Grid", "Energy", 310),
    "ADANIPORTS.NS": ("Adani Ports", "Industrials", 1400),
    "TATASTEEL.NS": ("Tata Steel", "Materials", 160),
    "BAJFINANCE.NS": ("Bajaj Finance", "Finance", 7200),
    "ASIANPAINT.NS": ("Asian Paints", "Materials", 2800),
    "DRREDDY.NS": ("Dr Reddy's", "Pharma", 6200),
}
INDICES = ["^NSEI", "^BSESN", "^NSEBANK", "^INDIAVIX"]
STOCKS = [s for s in SYMBOLS if s not in INDICES]
ALIASES = {"TATAMOTORS.NS": "TMPV.NS"}
TIMEFRAMES = {"1m": ("1d", "1m"), "5m": ("5d", "5m"), "15m": ("5d", "15m"),
              "1D": ("1d", "5m"), "1W": ("5d", "15m"), "1M": ("1mo", "1d"),
              "1Y": ("1y", "1d"), "5Y": ("10y", "1d")}
_cache = TTLCache(maxsize=256, ttl=90)
_fallback_cache = TTLCache(maxsize=256, ttl=12)
_lock = threading.RLock()
_retry_after: dict[str, float] = {}
_feed_pool = ThreadPoolExecutor(max_workers=8, thread_name_prefix="yahoo-feed")
_pending = {}
_columns = ["Open", "High", "Low", "Close", "Volume"]


def validate_symbol(symbol: str) -> str:
    symbol = ALIASES.get(symbol.upper(), symbol.upper())
    if symbol not in SYMBOLS:
        raise ValueError("Unknown market symbol.")
    return symbol


def sample_history(symbol: str, period: str, interval: str) -> pd.DataFrame:
    """Stable synthetic OHLCV, with a business-day calendar for daily bars."""
    seed = int(hashlib.sha256(symbol.encode()).hexdigest()[:8], 16)
    rng = np.random.default_rng(seed)
    if interval == "1d":
        count = {"1mo": 23, "3mo": 65, "1y": 260, "5y": 1305, "10y": 1565}.get(period, 260)
        dates = pd.bdate_range(end=pd.Timestamp.now(tz="UTC").normalize(), periods=count)
    else:
        minutes = int(interval[:-1])
        now = pd.Timestamp.now(tz="Asia/Kolkata")
        days = pd.bdate_range(end=now.normalize(), periods=7)
        sessions = []
        for day in days:
            start = day + pd.Timedelta(hours=9, minutes=15)
            bars = pd.date_range(start=start, periods=375 // minutes, freq=str(minutes) + "min")
            bars = bars[bars <= now]
            if len(bars):
                sessions.append(bars)
        dates = sessions[-1] if period == "1d" else sessions[-5].append(sessions[-4:])
    n = len(dates)
    base = SYMBOLS[symbol][2]
    returns = rng.normal(0.00045, 0.012 if interval == "1d" else 0.0015, n)
    close = base * np.exp(np.cumsum(returns) - np.sum(returns))
    opening = np.r_[close[0], close[:-1]] * np.exp(rng.normal(0, .003, n))
    spread = rng.uniform(.001, .012, n) if interval == "1d" else rng.uniform(.0002, .002, n)
    high = np.maximum(opening, close) * (1 + spread)
    low = np.minimum(opening, close) * (1 - spread)
    volume = rng.integers(300000, 8000000, n) if interval == "1d" else rng.integers(1000, 80000, n)
    return pd.DataFrame(dict(Open=opening, High=high, Low=low, Close=close, Volume=volume), index=dates)


def _fetch_yahoo(symbol: str, timeframe: str) -> pd.DataFrame:
    period, interval = TIMEFRAMES[timeframe]
    frame = yf.Ticker(symbol).history(period=period, interval=interval, auto_adjust=True, timeout=4)
    if frame is None or len(frame) < 3 or not set(_columns).issubset(frame.columns):
        raise ValueError("No usable Yahoo history.")
    frame = frame[_columns].replace([np.inf, -np.inf], np.nan).dropna()
    frame = frame[(frame[["Open", "High", "Low", "Close"]] > 0).all(axis=1)].sort_index()
    if len(frame) < 3:
        raise ValueError("No usable Yahoo history.")
    return frame.tail(1565) if timeframe == "5Y" else frame


def history(symbol: str, timeframe: str = "1M", demo: bool = False, wait: float = 3.5) -> tuple[pd.DataFrame, str]:
    symbol = validate_symbol(symbol)
    if timeframe not in TIMEFRAMES:
        raise ValueError("Unknown timeframe.")
    key = (symbol, timeframe, demo)
    with _lock:
        if key in _cache:
            return _cache[key]
        if key in _fallback_cache:
            return _fallback_cache[key]
    period, interval = TIMEFRAMES[timeframe]
    future = None
    if not demo and time.monotonic() >= _retry_after.get(symbol, 0):
        with _lock:
            future = _pending.get(key)
            if future is None:
                future = _feed_pool.submit(_fetch_yahoo, symbol, timeframe)
                _pending[key] = future

                def complete(done):
                    with _lock:
                        _pending.pop(key, None)
                        try:
                            _cache[key] = (done.result(), "Yahoo Finance")
                        except Exception as exc:
                            log.info("Yahoo history unavailable for %s: %s", symbol, type(exc).__name__)
                            _retry_after[symbol] = time.monotonic() + 30
                future.add_done_callback(complete)
        try:
            frame = future.result(timeout=wait)
            return frame, "Yahoo Finance"
        except FutureTimeout:
            # A slow provider must not block the terminal. The callback upgrades
            # the cache if an in-flight request eventually succeeds.
            pass
        except Exception:
            # The completion callback records the provider failure.
            pass
    frame = sample_history(symbol, period, interval)
    source = "Demo data"
    with _lock:
        if key in _cache and _cache[key][1] == "Yahoo Finance":
            return _cache[key]
        (_cache if demo else _fallback_cache)[key] = (frame, source)
    return frame, source


def indicators(frame: pd.DataFrame) -> pd.DataFrame:
    out = frame.copy()
    c = out.Close
    out["sma20"] = c.rolling(20, min_periods=20).mean()
    out["ema20"] = c.ewm(span=20, adjust=False).mean()
    delta = c.diff()
    gain = delta.clip(lower=0).ewm(alpha=1/14, adjust=False).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1/14, adjust=False).mean()
    out["rsi"] = (100 - 100 / (1 + gain / loss.replace(0, np.nan))).fillna(
        pd.Series(np.where(gain > 0, 100.0, 50.0), index=out.index))
    out["macd"] = c.ewm(span=12, adjust=False).mean() - c.ewm(span=26, adjust=False).mean()
    out["signal"] = out.macd.ewm(span=9, adjust=False).mean()
    out["bb_upper"] = out.sma20 + 2 * c.rolling(20).std()
    out["bb_lower"] = out.sma20 - 2 * c.rolling(20).std()
    prev = c.shift()
    tr = pd.concat([out.High-out.Low, (out.High-prev).abs(), (out.Low-prev).abs()], axis=1).max(axis=1)
    out["atr"] = tr.rolling(14).mean()
    return out


def candles(symbol: str, timeframe: str, demo: bool = False) -> dict:
    symbol = validate_symbol(symbol)
    frame, source = history(symbol, timeframe, demo)
    frame = indicators(frame)
    rows = []
    for timestamp, row in frame.iterrows():
        values = {k.lower(): float(v) if pd.notna(v) and np.isfinite(v) else None for k, v in row.items()}
        values["time"] = int(timestamp.timestamp())
        rows.append(values)
    return {"symbol": symbol, "source": source, "candles": rows}


def quote(symbol: str, demo: bool = False) -> dict:
    symbol = validate_symbol(symbol)
    frame, source = history(symbol, "1Y", demo)
    last, previous = frame.iloc[-1], frame.iloc[-2]
    close, prev = float(last.Close), float(previous.Close)
    recent = frame.tail(252)
    typical = float(last.High + last.Low + close) / 3
    width = float(last.High - last.Low)
    ind = indicators(frame)
    return {
        "symbol": symbol, "name": SYMBOLS[symbol][0], "sector": SYMBOLS[symbol][1],
        "price": close, "previous": prev, "change": close-prev, "change_pct": (close/prev-1)*100,
        "open": float(last.Open), "high": float(last.High), "low": float(last.Low),
        "volume": int(last.Volume), "high52": float(recent.High.max()), "low52": float(recent.Low.min()),
        "rsi": float(ind.rsi.iloc[-1]), "source": source,
        "spark": [float(v) for v in frame.Close.tail(30)],
        "pivot": typical, "supports": [2*typical-float(last.High), typical-width, float(last.Low)-2*(float(last.High)-typical)],
        "resistances": [2*typical-float(last.Low), typical+width, float(last.High)+2*(typical-float(last.Low))],
        "timestamp": int(frame.index[-1].timestamp()),
        "market_cap": None, "pe": None, "eps": None, "dividend_yield": None,
    }


def overview(demo: bool = False) -> dict:
    # A single cached snapshot avoids repeated network fan-out on page refresh.
    key = ("overview", demo)
    with _lock:
        if key in _cache:
            return _cache[key]
    with ThreadPoolExecutor(max_workers=len(SYMBOLS)) as pool:
        items = list(pool.map(lambda s: quote(s, demo), list(SYMBOLS)))
    stocks = [q for q in items if q["symbol"] in STOCKS]
    up = sum(q["change_pct"] > 0 for q in stocks)
    down = sum(q["change_pct"] < 0 for q in stocks)
    sectors = {}
    for q in stocks:
        sectors.setdefault(q["sector"], []).append(q["change_pct"])
    # Illustrative values are explicitly separated from observed market prices.
    day = datetime.now(timezone.utc).date()
    seed = int(day.strftime("%Y%m%d"))
    rng = np.random.default_rng(seed)
    flows = {"fii": round(float(rng.normal(-300, 1700)), 2),
             "dii": round(float(rng.normal(500, 1300)), 2), "source": "Demo data"}
    calendar = [{"event": "Illustrative inflation release", "date": (day + timedelta(days=3)).isoformat(), "source": "Demo data"},
                {"event": "Illustrative industrial production release", "date": (day + timedelta(days=7)).isoformat(), "source": "Demo data"}]
    result = {"indices": items[:4], "stocks": stocks, "breadth": {"advances": up, "declines": down,
              "unchanged": len(stocks)-up-down}, "sectors": [{"name": k, "change_pct": sum(v)/len(v), "count": len(v)}
              for k, v in sectors.items()], "sentiment": round(100*up/max(1, up+down)),
              "institutional_flows": flows, "calendar": calendar, "as_of": datetime.now(timezone.utc).isoformat()}
    if demo or all(q["source"] == "Yahoo Finance" for q in items):
        with _lock:
            _cache[key] = result
    return result

