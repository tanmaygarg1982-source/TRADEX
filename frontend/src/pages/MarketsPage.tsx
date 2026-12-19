import { Link } from "react-router-dom";
import { useSearchParams } from "react-router-dom";
import { useState } from "react";
import { useResource } from "../lib/useResource";
import type { Overview, Quote } from "../types/market";
import { DataState, money, PageHeading, Panel, pct, QuoteCard, SourceBadge, Sparkline, stockPath, tone } from "../components/terminal/Shared";

export function MarketClock() {
  const { data } = useResource<{ status: string; time: string }>("/market/clock", 30000);
  return <span className="clock-pill"><i />{data?.status ?? "Checking"} · {data ? new Date(data.time).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" }) : "—"} IST</span>;
}
function Movers({ title, items }: { title: string; items: Quote[] }) {
  return <Panel title={title}><div className="mover-list">{items.map((q) => <Link to={stockPath(q.symbol)} key={q.symbol}>
    <div><b>{q.name}</b><small>{q.symbol}</small></div><Sparkline values={q.spark} height={28} /><strong className={tone(q.change_pct)}>{pct(q.change_pct)}</strong>
  </Link>)}</div></Panel>;
}
export default function MarketsPage() {
  const [params] = useSearchParams();
  const [demo, setDemo] = useState(params.get("demo") === "true");
  const { data, loading, error, reload } = useResource<Overview>("/market/overview" + (demo ? "?demo=true" : ""), 30000);
  const sorted = [...(data?.stocks ?? [])].sort((a, b) => b.change_pct-a.change_pct);
  return <div className="page-wrap terminal-page">
    <PageHeading eyebrow="MARKET TERMINAL" title="Indian markets" description="Indices, sector rotation and breadth across the TRADEX equity universe.">
      <MarketClock /><button className="chip" onClick={() => setDemo(!demo)}>{demo ? "Use live feed" : "Use demo data"}</button>
      <button className="chip" onClick={reload}>Refresh</button>
    </PageHeading>
    <DataState loading={loading} error={error} />
    {data && <>
      <div className="quote-grid">{data.indices.map((q) => <QuoteCard key={q.symbol} quote={q} />)}</div>
      <div className="two-column"><Movers title="Top gainers" items={sorted.slice(0, 5)} /><Movers title="Top losers" items={sorted.slice(-5).reverse()} /></div>
      <div className="two-column">
        <Panel title="Sector heatmap" subtitle="Average change"><div className="heatmap">{data.sectors.map((s) =>
          <Link to={"/screener?sector=" + encodeURIComponent(s.name)} key={s.name} style={{ gridColumn: "span " + Math.min(4, s.count + 1), gridRow: "span " + (s.count >= 4 ? 2 : 1), background: s.change_pct >= 0 ? "rgba(0,185,126," + Math.min(.65, .18+Math.abs(s.change_pct)/7) + ")" : "rgba(223,57,93," + Math.min(.65, .18+Math.abs(s.change_pct)/7) + ")" }}>
            <b>{s.name}</b><span>{pct(s.change_pct)}</span><small>{s.count} stocks</small>
          </Link>)}</div></Panel>
        <Panel title="Fear & Greed proxy" subtitle="Universe breadth"><div className="pulse-gauge">
          <div className="gauge-ring" style={{ background: "conic-gradient(var(--accent) " + data.sentiment + "%, var(--surface-raised) 0)" }}><div><strong>{data.sentiment}</strong><small>/ 100</small></div></div>
          <div><h3>{data.sentiment >= 65 ? "Positive breadth" : data.sentiment <= 35 ? "Negative breadth" : "Balanced breadth"}</h3>
            <p className="muted">Advancing share of moving stocks. This is a breadth proxy.</p></div></div>
          <div className="breadth-bar"><span style={{ flex: data.breadth.advances || .01 }} /><span style={{ flex: data.breadth.declines || .01 }} /></div>
          <div className="split-label"><span className="positive">{data.breadth.advances} advances</span><span className="negative">{data.breadth.declines} declines</span></div>
        </Panel>
      </div>
      <div className="two-column"><Panel title="Institutional flows">{data.institutional_flows && <>
        <SourceBadge source={data.institutional_flows.source} /><div className="metric-grid">
          <div className="metric"><small>FII · ₹ crore</small><strong>{money(data.institutional_flows.fii)}</strong></div>
          <div className="metric"><small>DII · ₹ crore</small><strong>{money(data.institutional_flows.dii)}</strong></div></div>
        <p className="small-note muted">Illustrative values. Verify actual flows with exchange data.</p></>}</Panel>
        <Panel title="Economic calendar"><SourceBadge source="Demo data" />{data.calendar.map((event) =>
          <div className="record-line" key={event.event}><span>{event.event}</span><small>{event.date}</small></div>)}
          <p className="small-note muted">Illustrative dates. Check official announcements before use.</p></Panel></div>
      <Panel title="Equity universe" subtitle={money(data.stocks.length) + " instruments"}><div className="quote-grid">{data.stocks.slice(0, 8).map((q) => <QuoteCard key={q.symbol} quote={q} />)}</div>
        <Link className="button button--secondary" to="/screener">Open full screener</Link></Panel>
    </>}
  </div>;
}

