import { useState } from "react";
import { Link } from "react-router-dom";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useResource } from "../lib/useResource";
import type { Instrument } from "../types/market";
import { DataState, money, PageHeading, Panel, SourceBadge } from "../components/terminal/Shared";

export function SymbolSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data } = useResource<Instrument[]>("/symbols");
  return <select aria-label="Select instrument" value={value} onChange={(e) => onChange(e.target.value)}>
    {data?.map((s) => <option key={s.symbol} value={s.symbol}>{s.name}</option>)}</select>;
}
export function ComparePage() {
  const [first, setFirst] = useState("RELIANCE.NS"), [second, setSecond] = useState("TCS.NS");
  const { data, loading, error } = useResource<{ sources: string[]; correlation: number | null; series: { time: number; first: number; second: number }[] }>(
    "/compare?first=" + encodeURIComponent(first) + "&second=" + encodeURIComponent(second));
  return <div className="page-wrap terminal-page"><PageHeading eyebrow="RELATIVE PERFORMANCE" title="Compare stocks" description="Compare normalized one-year returns and daily return correlation." />
    <Panel title="Instrument pair"><div className="inline-actions"><SymbolSelect value={first} onChange={setFirst} /><span className="muted">vs</span><SymbolSelect value={second} onChange={setSecond} /></div>
      <DataState loading={loading} error={error} />{data && <><p className="small-note muted">Sources · {data.sources.join(", ")} · Correlation {data.correlation?.toFixed(3) ?? "Unavailable"}</p>
        <ResponsiveContainer width="100%" height={340}><LineChart data={data.series}><CartesianGrid stroke="#283953" strokeDasharray="3 3" />
          <XAxis dataKey="time" tickFormatter={(v) => new Date(v*1000).toLocaleDateString("en-IN", { month: "short" })} stroke="#8498b7" />
          <YAxis domain={["auto", "auto"]} stroke="#8498b7" /><Tooltip /><Line name={first} dataKey="first" stroke="#00c88b" dot={false} />
          <Line name={second} dataKey="second" stroke="#8b5cf6" dot={false} /></LineChart></ResponsiveContainer></>}
    </Panel></div>;
}
export function OptionsPage() {
  const [symbol, setSymbol] = useState("NIFTY"); 
  const actual = symbol === "NIFTY" ? "^NSEI" : symbol;
  const { data, loading, error } = useResource<{ spot: number; source: string; rows: { strike: number; call_oi: number; put_oi: number }[] }>("/options/" + encodeURIComponent(actual));
  return <div className="page-wrap terminal-page"><PageHeading eyebrow="DERIVATIVES LAB" title="Option-chain simulator" description="Explore a synthetic call and put open-interest table." />
    <Panel title="Sample chain"><SymbolSelect value={actual} onChange={setSymbol} /><DataState loading={loading} error={error} />
      {data && <><div className="inline-actions"><SourceBadge source={data.source} /><span className="mono">Sample spot ₹{money(data.spot)}</span></div>
        <div className="table-scroll"><table><thead><tr><th>Call OI</th><th>Strike</th><th>Put OI</th></tr></thead><tbody>{data.rows.map((r) => <tr key={r.strike}>
          <td><div className="oi-bar call" style={{ "--bar": r.call_oi/85000*100+"%" } as React.CSSProperties}>{r.call_oi.toLocaleString("en-IN")}</div></td>
          <td className="mono">{money(r.strike)}</td><td><div className="oi-bar put" style={{ "--bar": r.put_oi/85000*100+"%" } as React.CSSProperties}>{r.put_oi.toLocaleString("en-IN")}</div></td>
        </tr>)}</tbody></table></div></>}</Panel></div>;
}
export function ToolsPage() {
  const [capital, setCapital] = useState(100000), [risk, setRisk] = useState(1), [entry, setEntry] = useState(1000), [stop, setStop] = useState(980);
  const [move, setMove] = useState(3);
  const distance = Math.abs(entry-stop);
  return <div className="page-wrap terminal-page"><PageHeading eyebrow="RESEARCH UTILITIES" title="Research tools" description="Plan scenarios and review risk before recording a trade." />
    <div className="two-column"><Panel title="Position size calculator"><div className="form-grid">
      {([["Capital", capital, setCapital], ["Risk budget %", risk, setRisk], ["Entry", entry, setEntry], ["Stop", stop, setStop]] as const).map(([label, value, setter]) =>
        <label key={label}>{label}<input type="number" min="0" step="any" value={value} onChange={(e) => setter(Math.max(0, Number(e.target.value)))} /></label>)}
    </div><div className="metric"><small>Estimated whole units</small><strong>{distance ? Math.floor(capital*risk/100/distance) : "—"}</strong></div>
      <p className="small-note muted">Ignores fees, slippage and capital constraints. Stops may fill at a different price.</p></Panel>
      <Panel title="Price scenario"><label>Hypothetical move · {move}%<input type="range" min="-20" max="20" value={move} onChange={(e) => setMove(+e.target.value)} /></label>
        <div className="metric"><small>Scenario price from entry</small><strong>₹{money(entry*(1+move/100))}</strong></div></Panel></div>
    <div className="two-column"><Panel title="Compare instruments"><p className="muted">Review normalized performance and return correlation.</p><Link className="button button--secondary" to="/compare">Open comparison</Link></Panel>
      <Panel title="Options simulator"><p className="muted">Inspect an illustrative open-interest chain.</p><Link className="button button--secondary" to="/options">Open options lab</Link></Panel></div>
    <Panel title="Daily research checklist">{["Review market breadth", "Check price and volume", "Review model uncertainty", "Record risk and exit plan"].map((s) =>
      <label className="check-row" key={s}><input type="checkbox" />{s}</label>)}</Panel>
  </div>;
}

