export interface PatternCandle { o: number; c: number; h: number; l: number }
export function detectPattern(candle: PatternCandle, previous?: PatternCandle): string {
  const { o, c, h, l } = candle;
  const body = Math.abs(c-o), range = h-l;
  if (range <= 0) return "Neutral";
  if (body/range < .12) return "Doji";
  if (previous && previous.c < previous.o && c > o && o <= previous.c && c >= previous.o) return "Bullish engulfing";
  if (Math.min(o,c)-l >= body*2 && h-Math.max(o,c) <= body) return "Hammer";
  return "Neutral";
}
