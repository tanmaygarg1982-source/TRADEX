import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, BarChart3, BrainCircuit, ChevronLeft, ChevronRight, ListFilter, NotebookPen, ShieldCheck } from "lucide-react";
import { useResource } from "../lib/useResource";
import type { Quote } from "../types/market";
import { money, pct, SourceBadge, tone } from "../components/terminal/Shared";
import { ScrollStory } from "../components/terminal/ScrollStory";

const HeroScene = lazy(() => import("../components/terminal/HeroScene"));
function SceneFallback() {
  return <div className="scene-fallback" aria-hidden="true"><svg viewBox="0 0 500 260">
    {Array.from({ length: 12 }, (_, i) => <g key={i} transform={"translate(" + (25+i*39) + " " + (190-i*12) + ")"} fill={i%4 === 2 ? "#ff3d6e" : "#00f5a0"}>
      <rect x="-1" y="-30" width="2" height="66" /><rect x="-9" y="-19" width="18" height="40" rx="3" />
    </g>)}
  </svg></div>;
}
const features = [
  { icon: BarChart3, title: "Market terminal", text: "Indices, breadth and sector performance in one view.", path: "/markets" },
  { icon: BrainCircuit, title: "AI research lab", text: "Explore model estimates and held-out evaluation.", path: "/predict" },
  { icon: ListFilter, title: "Stock screener", text: "Filter the NSE universe by technical conditions.", path: "/screener" },
  { icon: NotebookPen, title: "Trade journal", text: "Record decisions, risk levels and outcomes.", path: "/journal" },
];
function Counter({ value, label }: { value: number; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(value);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      const start = performance.now();
      const run = (t: number) => { const p = Math.min(1, (t-start)/650); setCount(Math.round(value*p)); if (p < 1) frame = requestAnimationFrame(run); };
      frame = requestAnimationFrame(run); observer.disconnect();
    });
    if (ref.current) observer.observe(ref.current);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [value]);
  return <div ref={ref} className="stat-counter"><strong>{count}</strong><span>{label}</span></div>;
}
export default function LandingPage() {
  const [params] = useSearchParams();
  const { data } = useResource<Quote[]>("/market/ticker" + (params.get("demo") === "true" ? "?demo=true" : ""), 15000);
  const gallery = useRef<HTMLDivElement>(null);
  const move = (direction: number) => gallery.current?.scrollBy({ left: direction*330, behavior: "smooth" });
  return <div className="page-wrap landing-page">
    <section className="landing-hero">
      <div className="hero-copy"><div className="eyebrow"><span className="eyebrow-line" />INDIAN MARKET INTELLIGENCE</div>
        <h1>Market intelligence.<br /><span>Built for research.</span></h1>
        <p className="hero-description">Explore Indian equities, technical patterns and explainable machine learning in a unified research terminal.</p>
        <div className="hero-actions"><Link className="button button--primary" to="/markets">Explore markets <ArrowRight size={18} /></Link>
          <Link className="button button--secondary" to="/predict"><BrainCircuit size={18} /> AI research lab</Link></div>
        <div className="hero-meta"><span><ShieldCheck size={16} /> Educational research</span><span>● NSE &amp; BSE coverage</span></div>
      </div>
      <Suspense fallback={<SceneFallback />}><HeroScene /></Suspense>
    </section>
    <div className="ticker-window" aria-label="Market ticker"><div className="ticker-track">
      {[...(data ?? []), ...(data ?? [])].map((q, i) => <Link to={"/stock/" + encodeURIComponent(q.symbol)} key={q.symbol+i} className="ticker-item">
        <b>{q.name}</b><span className="mono">{money(q.price)}</span><span className={tone(q.change_pct)}>{pct(q.change_pct)}</span>
      </Link>)}
      {!data && <span className="ticker-item muted">Connecting to market feed…</span>}
    </div></div>
    {data && <div className="ticker-source"><SourceBadge source={data.some((q) => q.source === "Demo data") ? "Demo data" : "Yahoo Finance"} /></div>}
    <ScrollStory />
    <section className="landing-section"><div className="section-heading"><div><div className="eyebrow"><span className="eyebrow-line" />PLATFORM MODULES</div>
      <h2>Research workspace</h2></div><div className="gallery-controls">
        <button className="icon-button" onClick={() => move(-1)} aria-label="Previous features"><ChevronLeft size={18} /></button>
        <button className="icon-button" onClick={() => move(1)} aria-label="Next features"><ChevronRight size={18} /></button>
      </div></div>
      <div className="feature-gallery" ref={gallery}>{features.map(({ icon: Icon, title, text, path }) => <Link to={path} key={path} className="terminal-panel feature-card">
        <Icon size={28} /><h3>{title}</h3><p>{text}</p><span className="feature-link">Open module <ArrowRight size={15} /></span></Link>)}</div>
    </section>
    <section className="stats-band"><Counter value={25} label="NSE equities" /><Counter value={4} label="Market indices" />
      <Counter value={2} label="Model families" /><Counter value={11} label="Model features" /></section>
    <section className="landing-section"><div className="section-heading"><div><div className="eyebrow"><span className="eyebrow-line" />ILLUSTRATIVE FEEDBACK</div><h2>Researcher perspectives</h2></div></div>
      <div className="story-grid">{[["Student researcher", "The backtest and baseline make the model easier to explain in a viva."],
        ["Market observer", "The sector view helps me compare movement across the universe."],
        ["Journal user", "Keeping notes beside trade plans makes daily review simpler."]].map(([role, quote]) =>
        <figure className="terminal-panel feature-card" key={role}><blockquote>“{quote}”</blockquote><figcaption className="muted small-note">Example · {role}</figcaption></figure>)}</div>
    </section>
    <section className="landing-section"><div className="section-heading"><div><div className="eyebrow"><span className="eyebrow-line" />WORKSPACE PLANS</div><h2>Choose your workspace</h2></div></div>
      <div className="story-grid">{[["Free", "Market exploration"], ["Pro", "Research workspace"], ["Elite", "Advanced analysis"]].map(([name, desc]) =>
        <Link className="terminal-panel feature-card" to="/pricing" key={name}><h3>{name}</h3><p>{desc}</p><span className="feature-link">View plan <ArrowRight size={15} /></span></Link>)}</div>
      <p className="muted small-note">Plans are illustrative. All research tools are available for this educational project.</p>
    </section>
    <section className="landing-section"><div className="section-heading"><h2>Research FAQ</h2></div>
      {[["Where does the data come from?", "TRADEX requests Yahoo Finance data and labels synthetic fallback data when the feed is unavailable."],
        ["Are predictions investment advice?", "No. Estimates are educational experiments and can be wrong. Review the model's held-out metrics."],
        ["Can I save my research?", "Create an account to save watchlists, holdings, notes and price alerts."]].map(([q, a]) =>
        <details className="faq-item" key={q}><summary>{q}</summary><p>{a}</p></details>)}
    </section>
    <section className="terminal-panel cta-panel"><div><h2>Start your research</h2><p>Open the market terminal and explore the available instruments.</p></div>
      <Link to="/markets" className="button button--primary">Open terminal <ArrowRight size={17} /></Link></section>
  </div>;
}

