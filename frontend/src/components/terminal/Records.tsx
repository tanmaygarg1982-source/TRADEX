import { useState, type FormEvent, type ReactNode } from "react";
import { useAuthStore } from "../../stores/authStore";
import { Link } from "react-router-dom";
import { notify } from "./Shared";
export type { RecordRow } from "../../types/portfolio";

export interface Field {
  name: string; label: string; type?: "text" | "number" | "date" | "textarea" | "select";
  options?: string[]; optional?: boolean;
}
export function RequireAccount({ children }: { children: ReactNode }) {
  const { token, ready } = useAuthStore();
  if (!ready) return <div className="data-state">Restoring your session…</div>;
  if (!token) return <div className="terminal-panel account-prompt"><h2>Sign in to your workspace</h2>
    <p className="muted">Your records are private and linked to your account.</p><div className="inline-actions">
      <Link className="button button--primary" to="/login">Sign in</Link><Link className="button button--secondary" to="/signup">Create account</Link></div></div>;
  return <>{children}</>;
}
export function RecordForm({ fields, initial = {}, onSave, onCancel }: {
  fields: Field[]; initial?: Record<string, string | number | boolean | null | undefined>;
  onSave: (values: Record<string, string | null>) => Promise<void>; onCancel?: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.name, String(initial[f.name] ?? (f.options?.[0] ?? ""))])));
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      const cleaned = Object.fromEntries(fields.map((f) => [f.name, f.optional && !values[f.name] ? null : values[f.name]]));
      await onSave(cleaned);
    } catch (err) { notify(err instanceof Error ? err.message : "Save failed."); }
    finally { setBusy(false); }
  };
  return <form className="stack-form" onSubmit={(e) => void submit(e)}><div className="form-grid">{fields.map((f) => {
    const props = { value: values[f.name] ?? "", required: !f.optional,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setValues({ ...values, [f.name]: e.target.value }) };
    return <label key={f.name}>{f.label}{f.type === "select" ? <select {...props}>{f.options?.map((o) => <option key={o}>{o}</option>)}</select> :
      f.type === "textarea" ? <textarea {...props} rows={4} maxLength={10000} /> :
      <input {...props} type={f.type ?? "text"} step={f.type === "number" ? "any" : undefined} min={f.type === "number" ? "0" : undefined} />}</label>;
  })}</div><div className="inline-actions"><button className="button button--primary" disabled={busy}>{busy ? "Saving…" : "Save record"}</button>
    {onCancel && <button type="button" className="chip" onClick={onCancel}>Cancel</button>}</div></form>;
}

