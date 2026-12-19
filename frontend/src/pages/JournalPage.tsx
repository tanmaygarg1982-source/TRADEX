import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useResource } from "../lib/useResource";
import { request } from "../lib/api";
import { type Field, RecordForm, type RecordRow, RequireAccount } from "../components/terminal/Records";
import { DataState, money, notify, PageHeading, Panel, tone } from "../components/terminal/Shared";
import { Modal } from "../components/terminal/Modal";

const noteFields: Field[] = [
  { name: "symbol", label: "Stock symbol", optional: true }, { name: "title", label: "Title" },
  { name: "tag", label: "Tag", type: "select", options: ["Learning", "Intraday", "Swing", "Positional"] },
  { name: "content", label: "Research note", type: "textarea" },
];
const tradeFields: Field[] = [
  { name: "symbol", label: "Stock symbol" }, { name: "side", label: "Side", type: "select", options: ["Long", "Short"] },
  ...[["quantity", "Quantity"], ["entry", "Entry"], ["stop_loss", "Stop loss"], ["target", "Target"], ["exit_price", "Exit price"]]
    .map(([name, label]) => ({ name, label, type: "number" as const, optional: name === "exit_price" })),
];
interface TradeReport { trades: RecordRow[]; win_rate: number | null; total_pnl: number }
function Journal() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState<"notes" | "trades">("notes");
  const [editing, setEditing] = useState<RecordRow | "new" | null>(null);
  const notes = useResource<RecordRow[]>(tab === "notes" ? "/notes" : null);
  const trades = useResource<TradeReport>(tab === "trades" ? "/trades" : null);
  const active = tab === "notes" ? notes : trades;
  const rows = tab === "notes" ? notes.data ?? [] : trades.data?.trades ?? [];
  const save = async (values: Record<string, string | null>) => {
    const existing = editing && editing !== "new" ? editing : null;
    await request("/" + tab + (existing ? "/" + existing.id : ""), existing ? "PUT" : "POST", values);
    setEditing(null); active.reload(); notify("Journal saved.");
  };
  const remove = async (id: number) => {
    if (!window.confirm("Delete this journal record?")) return;
    try { await request("/" + tab + "/" + id, "DELETE"); active.reload(); notify("Record deleted."); } catch (e) { notify(String(e)); }
  };
  return <>
    <div className="tab-bar">{(["notes", "trades"] as const).map((v) => <button key={v} className={v === tab ? "selected" : ""} onClick={() => { setTab(v); setEditing(null); }}>{v}</button>)}</div>
    <Panel title={tab === "notes" ? "Research notes" : "Trade log"}><button className="button button--primary" onClick={() => setEditing("new")}>Add {tab === "notes" ? "note" : "trade"}</button>
      <DataState loading={active.loading} error={active.error} />
      {rows.map((r) => <article className="journal-record" key={r.id}><div><h3>{String(r.title ?? r.symbol)}</h3>
        <small className="muted">{String(r.tag ?? r.side)} · {String(r.symbol ?? "General")}</small>
        <p>{String(r.content ?? ("Entry ₹" + r.entry + " · SL ₹" + r.stop_loss + " · Target ₹" + r.target))}</p>
        {r.pnl != null && <span className={tone(Number(r.pnl))}>P&amp;L ₹{money(Number(r.pnl))}</span>}</div>
        <div className="inline-actions"><button className="chip" onClick={() => setEditing(r)}>Edit</button><button className="chip" onClick={() => void remove(r.id)}>Delete</button></div>
      </article>)}
      {!active.loading && !rows.length && <p className="muted small-note">No journal entries yet.</p>}
    </Panel>
    {tab === "trades" && trades.data && <Panel title="Trade analytics"><div className="metric-grid">
      <div className="metric"><small>Win rate</small><strong>{trades.data.win_rate == null ? "—" : trades.data.win_rate.toFixed(1)+"%"}</strong></div>
      <div className="metric"><small>Realized P&L</small><strong>₹{money(trades.data.total_pnl)}</strong></div></div>
      <ResponsiveContainer width="100%" height={220}><BarChart data={rows.filter((r) => r.pnl != null).map((r) => ({ symbol: r.symbol, pnl: Number(r.pnl) }))}>
        <XAxis dataKey="symbol" stroke="#8498b7" /><YAxis stroke="#8498b7" /><Tooltip /><Bar dataKey="pnl" fill="#00c88b" /></BarChart></ResponsiveContainer>
    </Panel>}
    {editing && <Modal title={(editing === "new" ? "Add " : "Edit ") + (tab === "notes" ? "note" : "trade")} onClose={() => setEditing(null)}>
      <RecordForm key={editing === "new" ? "new" : editing.id} fields={tab === "notes" ? noteFields : tradeFields}
        initial={editing === "new" ? { symbol: params.get("symbol") } : editing} onSave={save} onCancel={() => setEditing(null)} />
    </Modal>}
  </>;
}
export default function JournalPage() {
  return <div className="page-wrap terminal-page"><PageHeading eyebrow="DECISION LOG" title="Trade journal" description="Capture daily research, trade plans and outcomes." />
    <Link className="button button--secondary" to="/daily">Daily OHLCV entries</Link>
    <RequireAccount><Journal /></RequireAccount></div>;
}

