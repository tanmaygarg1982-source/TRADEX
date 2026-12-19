import { describe, expect, it } from "vitest";
import { detectPattern } from "./patterns";

describe("candle pattern rules", () => {
  it("detects a doji and a hammer", () => {
    expect(detectPattern({ o: 103, c: 103.2, h: 110, l: 97 })).toBe("Doji");
    expect(detectPattern({ o: 107, c: 109, h: 110, l: 94 })).toBe("Hammer");
  });
  it("requires a bearish previous body for bullish engulfing", () => {
    const candle = { o: 99, c: 110, h: 112, l: 97 };
    expect(detectPattern(candle, { o: 107, c: 102, h: 109, l: 100 })).toBe("Bullish engulfing");
    expect(detectPattern(candle)).toBe("Neutral");
  });
});
