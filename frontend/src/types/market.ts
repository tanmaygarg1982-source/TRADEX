export interface Quote {
  symbol: string; name: string; sector: string; price: number; previous: number;
  change: number; change_pct: number; open: number; high: number; low: number; volume: number;
  high52: number; low52: number; rsi: number; source: string; spark: number[];
  pivot: number; supports: number[]; resistances: number[]; timestamp: number;
  market_cap: number | null; pe: number | null; eps: number | null; dividend_yield: number | null;
}
export interface Instrument { symbol: string; name: string; sector: string }
export interface Candle {
  time: number; open: number; high: number; low: number; close: number; volume: number;
  sma20: number | null; ema20: number | null; bb_upper: number | null; bb_lower: number | null;
  rsi: number | null; macd: number | null; signal: number | null; atr: number | null;
}
export interface CandleResponse { symbol: string; source: string; candles: Candle[] }
export interface Overview {
  indices: Quote[]; stocks: Quote[]; breadth: { advances: number; declines: number; unchanged: number };
  sectors: { name: string; change_pct: number; count: number }[];
  sentiment: number; as_of: string; institutional_flows: { fii: number; dii: number; source: string } | null;
  calendar: { event: string; date: string; source: string }[];
}

