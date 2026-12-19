export interface Forecast {
  symbol: string; model_symbol: string; training_source: string; source: string; last_close: number;
  predicted_close: number; range_low: number; range_high: number; bullish_probability: number;
  bearish_probability: number; confidence: number; metrics: Record<string, number>;
  importance: Record<string, number>; backtest: { time: number; actual: number; predicted: number }[];
  trained_at: string; explanation: string;
}
