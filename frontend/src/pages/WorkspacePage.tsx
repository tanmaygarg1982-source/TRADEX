import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, LineChart, Line, XAxis, YAxis } from "recharts";
import { request } from "../lib/api";
import { useAuthStore } from "../stores/authStore";
import { useResource } from "../lib/useResource";
import { type Quote } from "../types/market";
import type { PortfolioReport } from "../types/portfolio";
import { Field, RecordForm, type RecordRow, RequireAccount } from "../components/terminal/Records";
import { DataState, money, notify, PageHeading, Panel, SourceBadge, stockPath, tone } from "../components/terminal/Shared";
import { Modal } from "../components/terminal/Modal";

const colors = ["#00c88b", "#3d7bff", "#8b5cf6", "#ffc857", "#ff5278", "#60c5d9"];
const symbolField: Field = { name: "symbol", label: "Symbol (e.g. RELIANCE.NS)" };
function WatchRow({ row, remove }: { row: RecordRow; remove: () => void }) {
  const symbol = String(row.symbol);
  const { data } = useResource<Quote>("/stock/" + encodeURIComponent(symbol), 90000);
  return <div className="record-line"><Link to={stockPath(symbol)}><b>{symbol}</b><small>{data?.name ?? "Loading quote"}</small></Link>
    {data && <><span>₹{money(data.price)}</span><SourceBadge source={data.source} /></>}
    <button className="chip" onClick={remove}>Remove</button></div>;
}
function Workspace() {
  const [tab, setTab] = useState<"watchlist" | "portfolio" | "alerts">("watchlist");
  const [modal, setModal] = useState(false);
  const watch = useResource<RecordRow[]>(tab === "watchlist" ? "/watchlist" : null);
  const portfolio = useResource<PortfolioReport>(tab === "portfolio" ? "/portfolio" : null);
  const history = useResource<{ series: { time: number; value: number }[]; sources: string[] }>(tab === "portfolio" ? "/portfolio/history" : null);
  const alerts = useResource<RecordRow[]>(tab === "alerts" ? "/alerts" : null);
  const active = tab === "watchlist" ? watch : tab === "portfolio" ? portfolio : alerts;
  const fields: Field[] = tab === "watchlist" ? [symbolField] : tab === "portfolio" ? [symbolField,
    { name: "quantity", label: "Quantity", type: "number" }, { name: "average_price", label: "Average price", type: "number" }] :
    [symbolField, { name: "threshold", label: "Price threshold", type: "number" }, { name: "direction", label: "Trigger", type: "select", options: ["above", "below"] }];
  const save = async (values: Record<string, string | null>) => {
    await request("/" + tab, "POST", values); setModal(false); active.reload(); notify("Record saved.");
  };
  const remove = async (id: number) => {
    if (!window.confirm("Remove this record?")) return;
    try { await request("/" + tab + "/" + id, "DELETE"); active.reload(); notify("Record removed."); }
    catch (e) { notify(String(e)); }
  };
  const allocation = (portfolio.data?.holdings ?? []).map((r) => ({ name: String(r.symbol), value: Number(r.value) }));
  return <>
    <div className="tab-bar">{(["watchlist", "portfolio", "alerts"] as const).map((v) => <button className={v === tab ? "selected" : ""} key={v} onClick={() => { setTab(v); setModal(false); }}>{v}</button>)}</div>
    <Panel title={tab[0].toUpperCase()+tab.slice(1)}><div className="inline-actions"><button className="button button--primary" onClick={() => setModal(true)}>Add {tab === "portfolio" ? "holding" : tab === "alerts" ? "alert" : "stock"}</button>
      <button className="chip" onClick={active.reload}>Refresh</button></div>
      <DataState loading={active.loading} error={active.error} />
      {tab === "watchlist" && watch.data?.map((r) => <WatchRow key={r.id} row={r} remove={() => void remove(r.id)} />)}
      {tab === "portfolio" && portfolio.data?.holdings.map((r) => <div className="record-line" key={r.id}>
        <Link to={stockPath(String(r.symbol))}><b>{String(r.symbol)}</b><small>{String(r.quantity)} units</small></Link>
        <span>₹{money(Number(r.value))}</span><span className={tone(Number(r.pnl))}>P&amp;L ₹{money(Number(r.pnl))}</span>
        <button className="chip" onClick={() => void remove(r.id)}>Remove</button></div>)}
      {tab === "alerts" && alerts.data?.map((r) => <div className="record-line" key={r.id}><b>{String(r.symbol)}</b>
        <span>{String(r.direction)} ₹{String(r.threshold)}</span><span className="muted">{r.active ? "Active" : "Triggered"}</span>
        <button className="chip" onClick={() => void remove(r.id)}>Remove</button></div>)}
      {((tab === "watchlist" && watch.data?.length === 0) || (tab === "portfolio" && portfolio.data?.holdings.length === 0) ||
        (tab === "alerts" && alerts.data?.length === 0)) && <p className="muted small-note">No records yet. Add one to get started.</p>}
    </Panel>
    {tab === "portfolio" && portfolio.data && <><div className="metric-cards">{[["Value", portfolio.data.value], ["Total P&L", portfolio.data.pnl], ["Day change", portfolio.data.day_change]].map(([k,v]) =>
      <div className="terminal-panel metric" key={k}><small>{k}</small><strong>₹{money(Number(v))}</strong></div>)}</div>
      <div className="two-column"><Panel title="Allocation">{allocation.length ? <ResponsiveContainer width="100%" height={240}><PieChart>
        <Pie data={allocation} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90}>{allocation.map((_, i) => <Cell key={i} fill={colors[i%colors.length]} />)}</Pie>
        <Tooltip /></PieChart></ResponsiveContainer> : <p className="muted">Add a holding to view allocation.</p>}</Panel>
        <Panel title="Value history" subtitle="Current holdings, historical prices">{history.data?.series.length ? <ResponsiveContainer width="100%" height={240}><LineChart data={history.data.series}>
          <XAxis dataKey="time" hide /><YAxis domain={["auto", "auto"]} stroke="#8498b7" /><Tooltip /><Line dataKey="value" stroke="#00c88b" dot={false} /></LineChart></ResponsiveContainer> :
          <p className="muted">No history available.</p>}<p className="small-note muted">Assumes today's quantities throughout. Sources: {history.data?.sources.join(", ")}</p></Panel></div></>}
    {modal && <Modal title="Add record" onClose={() => setModal(false)}><RecordForm fields={fields} onSave={save} onCancel={() => setModal(false)} /></Modal>}
  </>;
}
export default function WorkspacePage() {
  const { token, email, clear } = useAuthStore();
  const navigate = useNavigate();
  const signOut = async () => {
    try { await request("/auth/logout", "POST"); }
    catch { notify("Local session cleared. The server could not be reached."); }
    finally { clear(); navigate("/login"); }
  };
  return <div className="page-wrap terminal-page"><PageHeading eyebrow="PRIVATE RESEARCH" title="Portfolio & watchlist" description="Track holdings, saved instruments and price alerts." />
    {token && <div className="inline-actions"><span className="muted">{email}</span><button className="chip" onClick={() => void signOut()}>Sign out</button></div>}
    <RequireAccount><Workspace /></RequireAccount></div>;
}

