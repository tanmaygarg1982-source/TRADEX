import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, CheckCircle2, Database, Loader2 } from "lucide-react";
import { create } from "zustand";
import type { Quote } from "../../types/market";

export const money = (v: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(v);
export const pct = (v: number) => (v >= 0 ? "+" : "") + v.toFixed(2) + "%";
export const stockPath = (symbol: string) => "/stock/" + encodeURIComponent(symbol);
export const tone = (v: number) => v >= 0 ? "positive" : "negative";
export function PageHeading({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children?: ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" />{eyebrow}</div>
    <h1>{title}</h1><p>{description}</p></div><div className="heading-actions">{children}</div></div>;
}
export function Panel({ title, subtitle, children, className = "" }: { title?: string; subtitle?: string; children: ReactNode; className?: string }) {
  return <section className={"terminal-panel " + className}>{title && <div className="panel-heading"><h2>{title}</h2>{subtitle && <span>{subtitle}</span>}</div>}{children}</section>;
}
export function DataState({ loading, error }: { loading: boolean; error: string }) {
  if (loading) return <div className="data-state" role="status"><Loader2 size={20} className="spin" /> Loading research data…</div>;
  if (error) return <div className="data-state negative" role="alert"><AlertCircle size={20} />{error}</div>;
  return null;
}
export function SourceBadge({ source }: { source: string }) {
  return <span className={"source-badge " + (source === "Demo data" ? "demo" : "")}><Database size={12} />{source}</span>;
}
export function Sparkline({ values, positive, height = 48 }: { values: number[]; positive?: boolean; height?: number }) {
  const min = Math.min(...values), max = Math.max(...values), range = max-min || 1;
  const points = values.map((v, i) => (i/Math.max(1, values.length-1)*100).toFixed(2) + "," + (height-4-(v-min)/range*(height-8)).toFixed(2)).join(" ");
  const up = positive ?? values[values.length-1] >= values[0];
  return <svg className={up ? "spark positive" : "spark negative"} viewBox={"0 0 100 " + height} preserveAspectRatio="none" role="img" aria-label="Price trend">
    <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
  </svg>;
}
export function QuoteCard({ quote }: { quote: Quote }) {
  return <Link to={stockPath(quote.symbol) + (quote.source === "Demo data" ? "?demo=true" : "")} className="quote-card terminal-panel">
    <div className="quote-top"><span className="mono muted">{quote.symbol}</span><SourceBadge source={quote.source} /></div>
    <h3>{quote.name}</h3><div className="quote-price">{quote.sector === "Index" ? "" : "₹"}{money(quote.price)}</div>
    <div className="quote-bottom"><span className={tone(quote.change_pct)}>{pct(quote.change_pct)}</span>
      <Sparkline values={quote.spark} /></div>
  </Link>;
}
interface ToastState { message: string; show: (message: string) => void; clear: () => void }
const useToastStore = create<ToastState>((set) => ({ message: "", show: (message) => set({ message }), clear: () => set({ message: "" }) }));
export const notify = (message: string) => useToastStore.getState().show(message);
export function Toast() {
  const { message, clear } = useToastStore();
  useEffect(() => { if (!message) return; const t = window.setTimeout(clear, 4000); return () => window.clearTimeout(t); }, [message, clear]);
  return message ? <div className="toast" role="status"><CheckCircle2 size={18} />{message}<button onClick={clear} aria-label="Dismiss notification">×</button></div> : null;
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="data-state">{children}</div>;
}
export function useStoredState<T>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try { const saved = localStorage.getItem(key); return saved ? JSON.parse(saved) as T : initial; } catch { return initial; }
  });
  const update = (next: T) => { setValue(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Storage can be disabled. */ } };
  return [value, update];
}

