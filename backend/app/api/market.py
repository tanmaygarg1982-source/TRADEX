"""Market REST endpoints and a bounded WebSocket stream."""
import asyncio
from datetime import datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect

from ..services.market import SYMBOLS, candles, overview, quote, validate_symbol

router = APIRouter(tags=["Market"])


def market_clock() -> dict:
    try:
        now = datetime.now(ZoneInfo("Asia/Kolkata"))
    except ZoneInfoNotFoundError:
        from datetime import timezone, timedelta
        now = datetime.now(timezone(timedelta(hours=5, minutes=30)))
    minute = now.hour*60 + now.minute
    status = "Closed"
    if now.weekday() < 5:
        if 540 <= minute < 555:
            status = "Pre-open"
        elif 555 <= minute < 930:
            status = "Live"
        elif 930 <= minute < 960:
            status = "Post-close"
    return {"status": status, "time": now.isoformat(), "timezone": "IST", "holiday_calendar": False}


@router.get("/symbols")
def symbols():
    return [{"symbol": s, "name": v[0], "sector": v[1]} for s, v in SYMBOLS.items()]


@router.get("/market/clock")
def clock():
    return market_clock()


@router.get("/market/overview")
def market_overview(demo: bool = False):
    return overview(demo)


@router.get("/market/ticker")
def ticker(demo: bool = False):
    from concurrent.futures import ThreadPoolExecutor
    from ..services.market import INDICES, STOCKS
    with ThreadPoolExecutor(max_workers=len(INDICES + STOCKS[:4])) as pool:
        return list(pool.map(lambda symbol: quote(symbol, demo), INDICES + STOCKS[:4]))


@router.get("/market/caps")
def market_caps(demo: bool = False):
    from concurrent.futures import ThreadPoolExecutor
    from ..services.fundamentals import get_fundamentals
    from ..services.market import STOCKS
    if demo:
        # Synthetic capitalization is provided only in explicit demo mode.
        return {"source": "Demo data", "caps": {s: SYMBOLS[s][2]*1_000_000_000 for s in STOCKS}}
    with ThreadPoolExecutor(max_workers=4) as pool:
        values = list(pool.map(lambda symbol: get_fundamentals(symbol), STOCKS))
    return {"source": "Yahoo Finance", "caps": {s: v["market_cap"] for s, v in zip(STOCKS, values)}}


@router.get("/stock/{symbol}")
def stock(symbol: str, demo: bool = False):
    try:
        return quote(validate_symbol(symbol), demo)
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from None


@router.get("/stock/{symbol}/candles")
def stock_candles(symbol: str, timeframe: str = "1M", demo: bool = False):
    try:
        return candles(symbol, timeframe, demo)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None


@router.get("/stock/{symbol}/fundamentals")
def fundamentals(symbol: str, demo: bool = False):
    from cachetools import TTLCache, cached
    from ..services.fundamentals import get_fundamentals
    try:
        return get_fundamentals(validate_symbol(symbol), demo)
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from None


@router.get("/compare")
def compare(first: str, second: str, demo: bool = False):
    from ..services.market import history
    import numpy as np
    try:
        a, sa = history(first, "1Y", demo)
        b, sb = history(second, "1Y", demo)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    import pandas as pd
    joined = pd.concat([a.Close.rename("first"), b.Close.rename("second")], axis=1).dropna()
    if len(joined) < 3:
        raise HTTPException(422, "Insufficient overlapping data.")
    normalized = joined / joined.iloc[0] * 100
    correlation = joined.pct_change().corr().iloc[0, 1]
    return {"sources": [sa, sb], "correlation": float(correlation) if np.isfinite(correlation) else None,
            "series": [{"time": int(t.timestamp()), "first": float(r["first"]), "second": float(r["second"])}
                       for t, r in normalized.iterrows()]}


@router.get("/options/{symbol}")
def options(symbol: str):
    from ..services.options import sample_chain
    try:
        return sample_chain(validate_symbol(symbol))
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from None


@router.websocket("/ws/market/{symbol}")
async def market_stream(websocket: WebSocket, symbol: str):
    try:
        symbol = validate_symbol(symbol)
    except ValueError:
        await websocket.close(code=1008)
        return
    await websocket.accept()
    try:
        while True:
            data = await asyncio.to_thread(quote, symbol, websocket.query_params.get("demo") == "true")
            await websocket.send_json(data)
            await asyncio.sleep(30)
    except (WebSocketDisconnect, RuntimeError):
        return

