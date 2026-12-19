import { useState } from "react";
import { request } from "../lib/api";
import { useResource } from "../lib/useResource";
import { type Field, RecordForm, type RecordRow, RequireAccount } from "../components/terminal/Records";
import { DataState, money, notify, PageHeading, Panel } from "../components/terminal/Shared";
import { Modal } from "../components/terminal/Modal";

const fields: Field[] = [
  { name: "symbol", label: "Stock symbol" }, { name: "trading_date", label: "Trading date", type: "date" },
  ...["open", "high", "low", "close", "volume"].map((name) => ({ name, label: name[0].toUpperCase()+name.slice(1), type: "number" as const })),
];
function DailyRecords() {
  const { data, loading, error, reload } = useResource<RecordRow[]>("/daily-entries");
  const [editing, setEditing] = useState<RecordRow | "new" | null>(null);
  const save = async (values: Record<string, string | null>) => {
    const row = editing && editing !== "new" ? editing : null;
    await request("/daily-entries" + (row ? "/" + row.id : ""), row ? "PUT" : "POST", values);
    setEditing(null); reload(); notify("Daily entry saved.");
  };
  const remove = async (id: number) => {
    if (!window.confirm("Delete this daily entry?")) return;
    try { await request("/daily-entries/" + id, "DELETE"); reload(); notify("Entry deleted."); }
    catch (e) { notify(String(e)); }
  };
  return <><Panel title="Personal OHLCV records"><button className="button button--primary" onClick={() => setEditing("new")}>Add daily entry</button>
    <DataState loading={loading} error={error} />
    <div className="table-scroll"><table><thead><tr><th>Date</th><th>Symbol</th><th>Open</th><th>High</th><th>Low</th><th>Close</th><th>Volume</th><th>Actions</th></tr></thead>
      <tbody>{data?.map((r) => <tr key={r.id}><td>{String(r.trading_date)}</td><td>{String(r.symbol)}</td>
        {["open", "high", "low", "close"].map((k) => <td key={k}>{money(Number(r[k]))}</td>)}<td>{String(r.volume)}</td>
        <td><button className="chip" onClick={() => setEditing(r)}>Edit</button> <button className="chip" onClick={() => void remove(r.id)}>Delete</button></td>
      </tr>)}</tbody></table></div>{data?.length === 0 && <p className="muted">No daily entries yet.</p>}</Panel>
    {editing && <Modal title={editing === "new" ? "Add daily entry" : "Edit daily entry"} onClose={() => setEditing(null)}>
      <RecordForm key={editing === "new" ? "new" : editing.id} fields={fields} initial={editing === "new" ? {} : editing}
        onSave={save} onCancel={() => setEditing(null)} /></Modal>}</>;
}
export default function DailyPage() {
  return <div className="page-wrap terminal-page"><PageHeading eyebrow="MANUAL RESEARCH" title="Daily data entry"
    description="Save personal OHLCV observations. These records remain separate from the market feed and model training data." />
    <RequireAccount><DailyRecords /></RequireAccount></div>;
}

