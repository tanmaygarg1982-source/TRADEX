import { Accessibility, Activity, ChevronDown, Moon, Search, Sun, UserRound } from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useEffect, useRef } from "react";
import { useUiStore, type Accent } from "../../stores/uiStore";
import { useMarketStore } from "../../stores/marketStore";
import { useAuthStore } from "../../stores/authStore";
import { destinations } from "../terminal/CommandPalette";

export function Brand() {
  return <Link className="brand" to="/" aria-label="TRADEX home"><span className="brand__mark" aria-hidden="true">
    <svg viewBox="0 0 40 40" fill="none"><path d="M5 28 15 9l7 13 6-11 8 17h-8l-2-5-5 9-7-13-5 9Z" fill="currentColor" /></svg>
  </span><span className="brand__word">TRADEX<span className="brand__period">.</span></span></Link>;
}
export function Navbar({ openSearch }: { openSearch: () => void }) {
  const { theme, accent, reducedEffects, setTheme, setAccent, setReducedEffects } = useUiStore();
  const status = useMarketStore((s) => s.status);
  const email = useAuthStore((s) => s.email);
  const menu = useRef<HTMLDetailsElement>(null);
  const location = useLocation();
  useEffect(() => { if (menu.current) menu.current.open = false; }, [location]);
  return <header className="site-header"><div className="nav-shell">
    <Brand /><span className="nav-divider" aria-hidden="true" />
    <nav className="main-nav" aria-label="Main navigation">
      <NavLink to="/" end>Overview</NavLink><NavLink to="/markets">Markets</NavLink>
      <NavLink to="/predict">AI lab</NavLink><NavLink to="/screener">Screener</NavLink>
      <details className="nav-more" ref={menu}><summary>Explore <ChevronDown size={14} /></summary>
        <div className="nav-dropdown">{destinations.slice(4).map(([path, label]) => <Link key={path} to={path}>{label}</Link>)}</div>
      </details>
    </nav>
    <div className="nav-actions">
      <span className={"connection-dot connection-dot--" + status} title={"API " + status}><Activity size={15} /><span>{status === "online" ? "API online" : status === "checking" ? "Connecting" : "API offline"}</span></span>
      <button className="icon-button" onClick={openSearch} aria-label="Search, Control K" title="Search · Ctrl K"><Search size={18} /></button>
      <label className="accent-picker"><span className="sr-only">Accent color</span><select value={accent} onChange={(e) => setAccent(e.target.value as Accent)}>
        <option value="emerald">Emerald</option><option value="blue">Blue</option><option value="violet">Violet</option><option value="gold">Gold</option>
      </select></label>
      <button className="icon-button" aria-label="Toggle theme" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}</button>
      <button className={"icon-button " + (reducedEffects ? "icon-button--active" : "")} aria-label="Reduce visual effects" aria-pressed={reducedEffects} onClick={() => setReducedEffects(!reducedEffects)}><Accessibility size={18} /></button>
      <Link className="icon-button" to={email ? "/workspace" : "/login"} aria-label="Account" title={email ?? "Sign in"}><UserRound size={18} /></Link>
    </div>
  </div></header>;
}

