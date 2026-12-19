import { describe, expect, it } from "vitest";
import { formatNumber, formatPercent, formatRupees, formatIst } from "./format";

describe("Indian market formatting", () => {
  it("uses Indian digit grouping", () => {
    expect(formatNumber(1234567.5)).toBe("12,34,567.50");
    expect(formatRupees(1234567.5)).toContain("12,34,567.50");
  });

  it("preserves the sign of percentage changes", () => {
    expect(formatPercent(1.25)).toBe("+1.25%");
    expect(formatPercent(-0.5)).toBe("-0.50%");
    expect(formatPercent(0)).toBe("0.00%");
  });

  it("formats UTC timestamps in India time", () => {
    expect(formatIst("2026-01-01T00:00:00Z")).toContain("5:30");
  });
});
