import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { useResource } from "../../lib/useResource";
import type { Instrument } from "../../types/market";
import { Modal } from "./Modal";
import { stockPath } from "./Shared";

export const destinations = [
  ["/", "Overview"], ["/markets", "Markets"], ["/predict", "AI predictions"], ["/screener", "Screener"],
  ["/workspace", "Portfolio & watchlist"], ["/journal", "Trade journal"], ["/daily", "Daily data entry"], ["/learn", "Learn Academy"],
  ["/news", "News & sentiment"], ["/compare", "Compare stocks"], ["/options", "Options lab"],
  ["/tools", "Research tools"], ["/notifications", "Notifications"], ["/login", "Account"],
  ["/about", "About"], ["/pricing", "Pricing"], ["/contact", "Contact"],
];
export function CommandPalette({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const { data } = useResource<Instrument[]>("/symbols");
  const navigate = useNavigate();
  const matches = [...destinations.map(([path, label]) => ({ path, label })),
    ...(data ?? []).map((s) => ({ path: stockPath(s.symbol), label: s.name + " · " + s.symbol }))]
    .filter((item) => item.label.toLowerCase().includes(query.toLowerCase())).slice(0, 12);
  const go = (path: string) => { navigate(path); onClose(); };
  useEffect(() => { const el = document.querySelector<HTMLInputElement>("#command-search"); el?.focus(); }, []);
  return <Modal title="Search TRADEX" onClose={onClose}>
    <label className="search-field"><Search size={18} /><input id="command-search" value={query}
      onChange={(e) => setQuery(e.target.value)} placeholder="Search stocks or pages" onKeyDown={(e) => {
        if (e.key === "Enter" && matches[0]) go(matches[0].path);
      }} /></label>
    <div className="command-results">{matches.map((item) => <button key={item.path} onClick={() => go(item.path)}>{item.label}<span>↗</span></button>)}
      {!matches.length && <p className="muted">No matching results.</p>}</div>
  </Modal>;
}

