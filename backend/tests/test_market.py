import pytest
import threading
import time

from app.services.market import candles, history, indicators, quote, sample_history


def test_sample_is_valid_and_repeatable():
    a = sample_history("RELIANCE.NS", "10y", "1d")
    b = sample_history("RELIANCE.NS", "10y", "1d")
    assert a.equals(b)
    assert len(a) >= 1250
    assert (a.High >= a[["Open", "Close"]].max(axis=1)).all()
    assert (a.Low <= a[["Open", "Close"]].min(axis=1)).all()
    assert indicators(a).rsi.between(0, 100).all()


@pytest.mark.parametrize("timeframe", ["1m", "5m", "15m", "1D", "1W", "1M", "1Y", "5Y"])
def test_demo_timeframes(timeframe):
    result = candles("RELIANCE.NS", timeframe, True)
    assert result["source"] == "Demo data"
    assert len(result["candles"]) > 2
    times = [r["time"] for r in result["candles"]]
    assert times == sorted(set(times))


@pytest.mark.anyio
async def test_market_endpoints(client):
    response = await client.get("/api/stock/RELIANCE.NS?demo=true")
    assert response.status_code == 200
    assert response.json()["source"] == "Demo data"
    assert (await client.get("/api/stock/UNKNOWN?demo=true")).status_code == 404
    assert (await client.get("/api/stock/RELIANCE.NS/candles?timeframe=bad&demo=true")).status_code == 400
    overview = await client.get("/api/market/overview?demo=true")
    assert overview.status_code == 200
    assert len(overview.json()["stocks"]) >= 20
    compare = await client.get("/api/compare?first=RELIANCE.NS&second=TCS.NS&demo=true")
    assert compare.status_code == 200
    assert compare.json()["series"]


def test_slow_feed_returns_labelled_fallback_then_upgrades(monkeypatch):
    from app.services import market
    release = threading.Event()
    frame = sample_history("TCS.NS", "1y", "1d")
    def delayed(_symbol, _timeframe):
        release.wait(timeout=3)
        return frame
    monkeypatch.setattr(market, "_fetch_yahoo", delayed)
    market._cache.clear()
    market._fallback_cache.clear()
    market._retry_after.clear()
    try:
        _, source = history("TCS.NS", "1Y", wait=.01)
        assert source == "Demo data"
    finally:
        release.set()
    deadline = time.monotonic() + 3
    while time.monotonic() < deadline:
        result, source = history("TCS.NS", "1Y", wait=.1)
        if source == "Yahoo Finance":
            assert len(result) == len(frame)
            return
        time.sleep(.01)
    pytest.fail("Background feed did not upgrade the cache.")

