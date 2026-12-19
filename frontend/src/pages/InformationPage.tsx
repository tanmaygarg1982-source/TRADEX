import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { request } from "../lib/api";
import { notify, PageHeading, Panel } from "../components/terminal/Shared";

type Info = "about" | "pricing" | "privacy" | "terms" | "disclaimer" | "contact";
const content = {
  about: ["About TRADEX", "TRADEX is an educational Indian market research terminal combining market data, technical analysis, personal research records and explainable machine learning."],
  pricing: ["Workspace plans", "These tiers illustrate a possible product structure. All features are available in this educational build and no payments are collected."],
  privacy: ["Privacy", "Account email, password hashes and workspace records are stored in the configured database. Browser storage retains appearance preferences and a session indicator. Market requests are sent to the configured data provider."],
  terms: ["Terms of use", "Use this project for education and research. Market data availability depends on third-party providers. You are responsible for verifying information and complying with applicable terms."],
  disclaimer: ["Educational disclaimer", "Data may be delayed. For educational purposes only. Not financial advice. Model estimates and sample data can be inaccurate and should not be used as a trading recommendation."],
  contact: ["Contact", "Send feedback about the TRADEX research workspace. Messages are saved to the project database."],
};
export default function InformationPage({ page }: { page: Info }) {
  const [email, setEmail] = useState(""), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { await request("/contact", "POST", { email, message }); setMessage(""); notify("Message saved."); }
    catch (err) { notify(err instanceof Error ? err.message : "Could not save message."); } finally { setBusy(false); }
  };
  return <div className="page-wrap terminal-page"><PageHeading eyebrow="TRADEX INFORMATION" title={content[page][0]} description={content[page][1]} />
    {page === "pricing" && <div className="story-grid">{[["Free", "Market exploration"], ["Pro", "Research workspace"], ["Elite", "Advanced analysis"]].map(([name, desc]) =>
      <Panel title={name} key={name}><p>{desc}</p><p className="small-note muted">Illustrative plan</p><Link className="button button--secondary" to="/signup">Create account</Link></Panel>)}</div>}
    {page === "contact" && <Panel title="Feedback form"><form className="stack-form" onSubmit={(e) => void submit(e)}>
      <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>Message<textarea required minLength={10} maxLength={5000} rows={5} value={message} onChange={(e) => setMessage(e.target.value)} /></label>
      <button className="button button--primary" disabled={busy}>Save message</button></form></Panel>}
    <Link className="button button--secondary" to="/">Back to overview</Link>
  </div>;
}

