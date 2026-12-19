"""Causal features for next-session forecasting."""
import numpy as np
import pandas as pd

from ..services.market import indicators

FEATURES = ["return1", "return5", "sma_ratio", "ema_ratio", "rsi", "macd_ratio",
            "bb_width", "atr_ratio", "volume_change", "lag1", "lag2"]
WINDOW = 30


def features(frame: pd.DataFrame) -> pd.DataFrame:
    f = indicators(frame)
    c = f.Close
    r = np.log(c / c.shift(1))
    out = pd.DataFrame({
        "return1": r, "return5": np.log(c / c.shift(5)),
        "sma_ratio": c / f.sma20 - 1, "ema_ratio": c / f.ema20 - 1,
        "rsi": f.rsi / 100, "macd_ratio": f.macd / c,
        "bb_width": (f.bb_upper-f.bb_lower)/c, "atr_ratio": f.atr/c,
        "volume_change": np.log1p(f.Volume.clip(lower=0)).diff(),
        "lag1": r.shift(1), "lag2": r.shift(2),
    }, index=f.index)
    return out.replace([np.inf, -np.inf], np.nan).dropna()

