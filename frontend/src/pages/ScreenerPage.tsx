import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useResource } from "../lib/useResource";
import { request } from "../lib/api";
import { useAuthStore } from "../stores/authStore";
import type { Overview } from "../types/market";
import { DataState, money, notify, PageHeading, Panel, pct, Sparkline, stockPath, tone } from "../components/terminal/Shared";

interface Saved { id: number; name: string; criteria: Record<string, string> }
const initial = { minPrice: "", maxPrice: "", minChange: "", minVolume: "", minRsi: "", maxRsi: "", sector: "", range: "", minCap: "" };
export default function ScreenerPage() {
  const [params] = useSearchParams();
  const [filters, setFilters] = useState({ ...initial, sector: params.get("sector") ?? "" });
  const [sort, setSort] = useState("change_pct");
  const [name, setName] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  const token = useAuthStore((s) => s.token);
  const [demo, setDemo] = useState(params.get("demo") === "true");
  const source = useResource<Overview>("/market/overview" + (demo ? "?demo=true" : ""));
  const caps = useResource<{ caps: Record<string, number | null>; source: string }>(
    filters.minCap ? "/market/caps" + (demo ? "?demo=true" : "") : null);
  const update = (key: keyof typeof initial, value: string) => setFilters((old) => ({ ...old, [key]: value }));
  const rows = useMemo(() => (source.data?.stocks ?? []).filter((q) => {
    if (filters.sector && q.sector !== filters.sector) return false;
    if (filters.minPrice && q.price < +filters.minPrice || filters.maxPrice && q.price > +filters.maxPrice) return false;
    if (filters.minChange && q.change_pct < +filters.minChange || filters.minVolume && q.volume < +filters.minVolume) return false;
    if (filters.minRsi && q.rsi < +filters.minRsi || filters.maxRsi && q.rsi > +filters.maxRsi) return false;
    const cap = caps.data?.caps[q.symbol] ?? q.market_cap;
    if (filters.minCap && (cap === null || cap < +filters.minCap)) return false;
    if (filters.range === "high" && q.price < q.high52*.97 || filters.range === "low" && q.price > q.low52*1.03) return false;
    return true;
  }).sort((a, b) => Number(b[sort as "price" | "change_pct" | "volume" | "rsi"]) - Number(a[sort as "price" | "change_pct" | "volume" | "rsi"])), [source.data, filters, sort, caps.data]);
  const save = async () => {
    if (!token) { notify("Sign in to save filters."); return; }
    try { await request("/filters", "POST", { name, criteria: filters }); notify("Filter saved."); setName(""); }
    catch (e) { notify(e instanceof Error ? e.message : "Could not save."); }
  };
  const load = async () => { try { setSaved(await request<Saved[]>("/filters")); } catch (e) { notify(String(e)); } };
  return <div className="page-wrap terminal-page"><PageHeading eyebrow="UNIVERSE FILTERS" title="Stock screener" description="Build a focused list using price, momentum, volume and sector criteria.">
    <button className="chip" onClick={() => setDemo(!demo)}>{demo ? "Use live feed" : "Use demo data"}</button></PageHeading>
    <Panel title="Filter criteria"><div className="form-grid">
      {([["minPrice", "Min price"], ["maxPrice", "Max price"], ["minChange", "Min change %"], ["minVolume", "Min volume"],
        ["minRsi", "Min RSI"], ["maxRsi", "Max RSI"], ["minCap", "Min market cap"]] as const).map(([key, label]) =>
        <label key={key}>{label}<input type="number" value={filters[key]} onChange={(e) => update(key, e.target.value)} placeholder="Any" /></label>)}
      <label>Sector<select value={filters.sector} onChange={(e) => update("sector", e.target.value)}><option value="">All sectors</option>
        {[...new Set((source.data?.stocks ?? []).map((q) => q.sector))].sort().map((s) => <option key={s}>{s}</option>)}</select></label>
      <label>52-week proximity<select value={filters.range} onChange={(e) => update("range", e.target.value)}><option value="">Any</option><option value="high">Within 3% of high</option><option value="low">Within 3% of low</option></select></label>
      <label>Sort descending<select value={sort} onChange={(e) => setSort(e.target.value)}>{["change_pct", "price", "volume", "rsi"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select></label>
    </div><div className="inline-actions"><button className="chip" onClick={() => setFilters(initial)}>Reset</button>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Filter name" aria-label="Filter name" />
      <button className="chip" disabled={!name || !token} onClick={() => void save()}>Save filter</button>
      <button className="chip" disabled={!token} onClick={() => void load()}>Saved filters</button>
      {saved.map((s) => <button className="chip" key={s.id} onClick={() => setFilters({ ...initial, ...s.criteria })}>{s.name}</button>)}</div>
      <p className="small-note muted">Market cap is fetched when a minimum is entered. Missing values are excluded. {caps.loading && filters.minCap ? "Loading fundamentals…" : ""}</p></Panel>
    <DataState loading={source.loading} error={source.error} />
    <Panel title="Results" subtitle={rows.length + " instruments"}><div className="table-scroll"><table><thead><tr><th>Instrument</th><th>Sector</th><th>Price</th><th>Change</th><th>RSI</th><th>Volume</th><th>Trend</th></tr></thead>
      <tbody>{rows.map((q) => <tr key={q.symbol}><td><Link to={stockPath(q.symbol)}><b>{q.name}</b><small>{q.symbol}</small></Link></td><td>{q.sector}</td>
        <td>₹{money(q.price)}</td><td className={tone(q.change_pct)}>{pct(q.change_pct)}</td><td>{q.rsi.toFixed(1)}</td><td>{q.volume.toLocaleString("en-IN")}</td><td><Sparkline values={q.spark} height={26} /></td></tr>)}</tbody></table></div>
      {!rows.length && !source.loading && <p className="muted">No instruments match these filters.</p>}</Panel>
  </div>;
}

