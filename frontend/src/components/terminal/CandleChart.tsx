import { useEffect, useRef, useState } from "react";
import { createChart, CandlestickSeries, HistogramSeries, LineSeries, type IChartApi, type Time, type UTCTimestamp } from "lightweight-charts";
import { Download, ImageDown, MousePointer2 } from "lucide-react";
import type { Candle } from "../../types/market";
import { money } from "./Shared";

export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function CandleChart({ candles, symbol }: { candles: Candle[]; symbol: string }) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const [overlays, setOverlays] = useState<string[]>(["SMA"]);
  const [drawing, setDrawing] = useState(false);
  const [levels, setLevels] = useState<number[]>([]);
  const [hover, setHover] = useState<Candle | null>(null);
  const drawingRef = useRef(drawing); drawingRef.current = drawing;
  const levelsRef = useRef(levels); levelsRef.current = levels;
  useEffect(() => {
    if (!container.current || !candles.length) return;
    const api = createChart(container.current, {
      autoSize: true, height: 410, layout: { background: { color: "#0d1728" }, textColor: "#a9bad2" },
      grid: { vertLines: { color: "#1c2a40" }, horzLines: { color: "#1c2a40" } },
      rightPriceScale: { borderColor: "#253650" }, timeScale: { borderColor: "#253650", timeVisible: true },
    });
    chart.current = api;
    const series = api.addSeries(CandlestickSeries, { upColor: "#00c88b", downColor: "#ff5278", borderVisible: false,
      wickUpColor: "#00c88b", wickDownColor: "#ff5278" });
    series.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close })));
    const volume = api.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "volume" });
    volume.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, value: c.volume, color: c.close >= c.open ? "#008a6755" : "#d4446655" })));
    api.priceScale("volume").applyOptions({ scaleMargins: { top: .82, bottom: 0 } });
    const lines: [string, keyof Candle, string][] = [["SMA", "sma20", "#ffc857"], ["EMA", "ema20", "#6ba4ff"],
      ["Bands", "bb_upper", "#ad8aff"], ["Bands", "bb_lower", "#ad8aff"]];
    for (const [label, key, color] of lines) {
      if (!overlays.includes(label)) continue;
      const line = api.addSeries(LineSeries, { color, lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
      line.setData(candles.filter((c) => typeof c[key] === "number").map((c) => ({ time: c.time as UTCTimestamp, value: c[key] as number })));
    }
    levelsRef.current.forEach((price) => series.createPriceLine({ price, color: "#ffc857", lineWidth: 1, title: "Level" }));
    const byTime = new Map(candles.map((c) => [c.time, c]));
    api.subscribeCrosshairMove((param) => setHover(param.time ? byTime.get(Number(param.time as Time)) ?? null : null));
    api.subscribeClick((param) => {
      if (!drawingRef.current || !param.point) return;
      const price = series.coordinateToPrice(param.point.y);
      if (price !== null && price > 0) { setLevels((old) => [...old, Number(price)]); setDrawing(false); }
    });
    api.timeScale().fitContent();
    return () => { chart.current = null; api.remove(); };
  }, [candles, overlays, levels]);
  const toggle = (name: string) => setOverlays((old) => old.includes(name) ? old.filter((v) => v !== name) : [...old, name]);
  const csv = () => download(symbol + ".csv", new Blob(["time,open,high,low,close,volume\n" +
    candles.map((c) => [new Date(c.time*1000).toISOString(), c.open, c.high, c.low, c.close, c.volume].join(",")).join("\n")], { type: "text/csv" }));
  const png = () => chart.current?.takeScreenshot().toBlob((blob) => { if (blob) download(symbol + ".png", blob); });
  const c = hover ?? candles[candles.length-1];
  return <div className="candle-chart">
    <div className="chart-toolbar">{["SMA", "EMA", "Bands"].map((v) => <button className={"chip " + (overlays.includes(v) ? "selected" : "")} key={v} onClick={() => toggle(v)}>{v}</button>)}
      <button className={"chip " + (drawing ? "selected" : "")} onClick={() => setDrawing(!drawing)}><MousePointer2 size={14} /> Draw level</button>
      {levels.length > 0 && <button className="chip" onClick={() => setLevels([])}>Clear levels</button>}
      <button className="chip" onClick={csv}><Download size={14} /> CSV</button><button className="chip" onClick={png}><ImageDown size={14} /> PNG</button>
    </div>
    {drawing && <p className="small-note">Click a price level on the chart.</p>}
    {c && <div className="chart-ohlc mono">O {money(c.open)} · H {money(c.high)} · L {money(c.low)} · C {money(c.close)}</div>}
    <div className="chart-canvas" ref={container} role="img" aria-label={"Candlestick and volume chart for " + symbol} />
  </div>;
}

