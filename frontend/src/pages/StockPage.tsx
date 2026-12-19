import { useEffect, useState } from "react";
import { useParams, Link, useSearchParams } from "react-router-dom";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Star, NotebookPen } from "lucide-react";
import { useResource } from "../lib/useResource";
import { request, socketUrl } from "../lib/api";
import { useAuthStore } from "../stores/authStore";
import type { CandleResponse, Quote } from "../types/market";
import { CandleChart } from "../components/terminal/CandleChart";
import { DataState, money, notify, PageHeading, Panel, pct, SourceBadge, tone } from "../components/terminal/Shared";

export default function StockPage() {
  const requested = (useParams().symbol ?? "RELIANCE.NS").toUpperCase();
  const symbol = requested === "TATAMOTORS.NS" ? "TMPV.NS" : requested;
  const [params] = useSearchParams();
  const [demo, setDemo] = useState(params.get("demo") === "true");
  const query = demo ? "?demo=true" : "";
  const [timeframe, setTimeframe] = useState("1M");
  const [indicator, setIndicator] = useState<"rsi" | "macd">("rsi");
  const [live, setLive] = useState<Quote | null>(null);
  const token = useAuthStore((s) => s.token);
  const q = useResource<Quote>("/stock/" + encodeURIComponent(symbol) + query, 90000);
  const chart = useResource<CandleResponse>("/stock/" + encodeURIComponent(symbol) + "/candles?timeframe=" + timeframe + (demo ? "&demo=true" : ""));
  const fundamentals = useResource<{ market_cap: number | null; pe: number | null; eps: number | null; dividend_yield: number | null; source: string }>("/stock/" + encodeURIComponent(symbol) + "/fundamentals" + query);
  useEffect(() => {
    setLive(null);
    let ws: WebSocket | undefined;
    try {
      ws = new WebSocket(socketUrl(symbol) + (demo ? "?demo=true" : ""));
      ws.onmessage = (e) => { try { const data = JSON.parse(e.data as string) as Quote; if (data.symbol === symbol) setLive(data); } catch { /* Ignore malformed updates. */ } };
    } catch { /* REST polling remains available. */ }
    return () => ws?.close();
  }, [symbol, demo]);
  const quote = live ?? q.data;
  const watch = async () => {
    if (!token) { notify("Sign in to save a watchlist."); return; }
    try { await request("/watchlist", "POST", { symbol }); notify("Added to watchlist."); }
    catch (e) { notify(e instanceof Error ? e.message : "Could not save."); }
  };
  const range = quote ? Math.max(0, Math.min(100, (quote.price-quote.low52)/(quote.high52-quote.low52 || 1)*100)) : 0;
  return <div className="page-wrap terminal-page">
    <PageHeading eyebrow="SECURITY ANALYSIS" title={quote?.name ?? symbol} description={symbol + " · " + (quote?.sector ?? "Market instrument")}>
      <button className="chip" onClick={() => { setLive(null); setDemo(!demo); }}>{demo ? "Use live feed" : "Use demo data"}</button>
      {token ? <button className="button button--secondary" onClick={() => void watch()}><Star size={16} /> Watch</button> : <Link to="/login" className="button button--secondary"><Star size={16} /> Sign in to watch</Link>}
      <Link className="button button--secondary" to={"/journal?symbol=" + encodeURIComponent(symbol)}><NotebookPen size={16} /> Add note</Link>
    </PageHeading>
    <DataState loading={q.loading} error={q.error} />
    {quote && <><div className="price-summary"><strong className="price-flash" key={quote.price}>{quote.sector === "Index" ? "" : "₹"}{money(quote.price)}</strong><span className={tone(quote.change_pct)}>{pct(quote.change_pct)}</span><SourceBadge source={quote.source} /></div>
      <Panel title="Price action" subtitle="Candles & volume">
        <div className="chart-toolbar">{["1m", "5m", "15m", "1D", "1W", "1M", "1Y"].map((v) =>
          <button className={"chip " + (timeframe === v ? "selected" : "")} key={v} onClick={() => setTimeframe(v)}>{v}</button>)}</div>
        <DataState loading={chart.loading} error={chart.error} />{chart.data && <><SourceBadge source={chart.data.source} /><CandleChart candles={chart.data.candles} symbol={symbol} /></>}
      </Panel>
      <Panel title="Technical indicators"><div className="chart-toolbar">{(["rsi", "macd"] as const).map((v) =>
        <button className={"chip " + (indicator === v ? "selected" : "")} key={v} onClick={() => setIndicator(v)}>{v.toUpperCase()}</button>)}</div>
        <ResponsiveContainer width="100%" height={210}><LineChart data={chart.data?.candles ?? []}><XAxis dataKey="time" hide /><YAxis width={48} domain={indicator === "rsi" ? [0, 100] : ["auto", "auto"]} stroke="#8498b7" />
          <Tooltip contentStyle={{ background: "#142139", border: "1px solid #34435c" }} /><Line dataKey={indicator} stroke="#8b5cf6" dot={false} strokeWidth={2} />
          {indicator === "macd" && <Line dataKey="signal" stroke="#ffc857" dot={false} />}</LineChart></ResponsiveContainer>
      </Panel>
      <div className="two-column"><Panel title="Session statistics"><div className="metric-grid">{[["Open", quote.open], ["High", quote.high], ["Low", quote.low], ["Close", quote.price], ["Previous close", quote.previous], ["Volume", quote.volume]].map(([label, value]) =>
        <div className="metric" key={label}><small>{label}</small><strong>{money(Number(value))}</strong></div>)}</div>
        <div className="range-track"><i style={{ left: range + "%" }} /></div><div className="split-label"><small>52W ₹{money(quote.low52)}</small><small>₹{money(quote.high52)}</small></div>
      </Panel><Panel title="Pivot levels"><div className="metric-grid">{quote.supports.map((v, i) => <div className="metric" key={i}><small>S{i+1}</small><strong className="positive">{money(v)}</strong></div>)}
        {quote.resistances.map((v, i) => <div className="metric" key={i}><small>R{i+1}</small><strong className="negative">{money(v)}</strong></div>)}</div></Panel></div>
      <Panel title="Fundamentals"><div className="metric-grid">{[["Market cap", fundamentals.data?.market_cap], ["P/E", fundamentals.data?.pe], ["EPS", fundamentals.data?.eps], ["Dividend yield", fundamentals.data?.dividend_yield]].map(([label, value]) =>
        <div className="metric" key={String(label)}><small>{label}</small><strong>{value == null ? "Unavailable" : money(Number(value))}</strong></div>)}</div></Panel>
    </>}
  </div>;
}

