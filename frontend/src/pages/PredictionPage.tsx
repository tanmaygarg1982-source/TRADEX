import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Bar, BarChart } from "recharts";
import { useResource } from "../lib/useResource";
import type { Instrument } from "../types/market";
import type { Forecast } from "../types/prediction";
import { DataState, money, PageHeading, Panel, SourceBadge } from "../components/terminal/Shared";

export default function PredictionPage() {
  const [symbol, setSymbol] = useState("RELIANCE.NS");
  const [params] = useSearchParams();
  const [demo, setDemo] = useState(params.get("demo") === "true");
  const symbols = useResource<Instrument[]>("/symbols");
  const result = useResource<Forecast>("/predict/" + encodeURIComponent(symbol) + (demo ? "?demo=true" : ""));
  const f = result.data;
  const band = f ? [{ name: "Last close", value: f.last_close, range: [f.last_close, f.last_close] },
    { name: "Next session", value: f.predicted_close, range: [f.range_low, f.range_high] }] : [];
  const tip = { background: "#142139", border: "1px solid #34435c" };
  return <div className="page-wrap terminal-page"><PageHeading eyebrow="MACHINE LEARNING LAB" title="AI predictions" description="Inspect model estimates, uncertainty and held-out performance.">
    <select value={symbol} onChange={(e) => setSymbol(e.target.value)} aria-label="Select stock">{symbols.data?.filter((s) => !s.symbol.startsWith("^")).map((s) => <option key={s.symbol} value={s.symbol}>{s.name}</option>)}</select>
    <button className="chip" onClick={() => setDemo(!demo)}>{demo ? "Use live input" : "Use demo input"}</button></PageHeading>
    <div className="notice">Educational experiment. Forecasts are uncertain and are not financial advice.</div>
    <DataState loading={result.loading} error={result.error} />
    {f && <><div className="inline-actions"><SourceBadge source={f.source} /><span className="muted small-note">Model · {f.model_symbol} · {f.training_source}</span></div>
      <div className="metric-cards">{[["Predicted close", "₹" + money(f.predicted_close)], ["Bullish probability", (f.bullish_probability*100).toFixed(1)+"%"],
      ["Direction confidence", (f.confidence*100).toFixed(1)+"%"], ["Test accuracy", (f.metrics.directional_accuracy*100).toFixed(1)+"%"]].map(([label, value]) =>
      <div className="terminal-panel metric" key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
      <Panel title="Forecast interval" subtitle="Held-out residual range"><SourceBadge source={f.source} />
        <ResponsiveContainer width="100%" height={250}><AreaChart data={band}><CartesianGrid stroke="#253650" strokeDasharray="3 3" /><XAxis dataKey="name" stroke="#8498b7" />
          <YAxis domain={["auto", "auto"]} stroke="#8498b7" /><Tooltip contentStyle={tip} />
          <Area dataKey="range" stroke="#8b5cf6" fill="#8b5cf6" fillOpacity={.2} /><Line dataKey="value" stroke="#00d995" /></AreaChart></ResponsiveContainer>
      </Panel>
      <div className="two-column"><Panel title="Evaluation"><div className="metric-grid">
        {[["MAE", f.metrics.mae], ["RMSE", f.metrics.rmse], ["Naive MAE", f.metrics.naive_mae], ["Naive RMSE", f.metrics.naive_rmse]].map(([label, v]) =>
          <div className="metric" key={label}><small>{label}</small><strong>{money(Number(v))}</strong></div>)}</div>
        <p className="small-note muted">Model trained on {f.model_symbol} · {f.training_source}. {f.model_symbol !== f.symbol && "A reference model is applied to this instrument."}</p>
      </Panel><Panel title="Feature importance"><ResponsiveContainer width="100%" height={250}><BarChart data={Object.entries(f.importance).map(([name, value]) => ({ name, value })).sort((a,b) => b.value-a.value).slice(0, 6)} layout="vertical">
        <XAxis type="number" hide /><YAxis type="category" dataKey="name" width={95} stroke="#8498b7" /><Tooltip contentStyle={tip} /><Bar dataKey="value" fill="#8b5cf6" radius={4} /></BarChart></ResponsiveContainer></Panel></div>
      <Panel title="Held-out backtest"><ResponsiveContainer width="100%" height={290}><LineChart data={f.backtest}>
        <CartesianGrid stroke="#253650" strokeDasharray="3 3" /><XAxis dataKey="time" tickFormatter={(v) => new Date(v*1000).toLocaleDateString("en-IN")} stroke="#8498b7" />
        <YAxis domain={["auto", "auto"]} stroke="#8498b7" /><Tooltip contentStyle={tip} labelFormatter={(v) => new Date(Number(v)*1000).toLocaleDateString("en-IN")} />
        <Line dataKey="actual" stroke="#00d995" dot={false} /><Line dataKey="predicted" stroke="#8b5cf6" dot={false} /></LineChart></ResponsiveContainer></Panel>
      <Panel title="How to read this"><p>{f.explanation}</p><p className="muted small-note">Evaluation belongs to the training symbol and period. Direction confidence is the classifier's larger probability, not a calibrated guarantee.</p></Panel>
    </>}
  </div>;
}

