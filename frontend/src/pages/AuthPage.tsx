import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LockKeyhole } from "lucide-react";
import { request, type Session } from "../lib/api";
import { useAuthStore } from "../stores/authStore";
import { notify, Panel } from "../components/terminal/Shared";

export type AuthMode = "login" | "signup" | "forgot" | "reset";
export default function AuthPage({ mode }: { mode: AuthMode }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState(() => mode === "reset" ? new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "" : "");
  useEffect(() => {
    if (mode === "reset" && window.location.hash) window.history.replaceState(null, "", window.location.pathname);
  }, [mode]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const titles = { login: "Sign in", signup: "Create account", forgot: "Recover password", reset: "Reset password" };
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setMessage("");
    try {
      if (mode === "login" || mode === "signup") {
        const session = await request<Session>("/auth/" + mode, "POST", { email, password });
        setSession(session.access_token, session.email); notify("Signed in."); navigate("/workspace");
      } else if (mode === "forgot") {
        const result = await request<{ message: string; development_token?: string }>("/auth/forgot-password", "POST", { email });
        setMessage(result.development_token ? "Local development reset token: " + result.development_token : result.message);
        if (result.development_token) sessionStorage.setItem("tradex-reset", result.development_token);
      } else {
        await request("/auth/reset-password", "POST", { token: token || sessionStorage.getItem("tradex-reset"), password });
        sessionStorage.removeItem("tradex-reset"); notify("Password reset."); navigate("/login");
      }
    } catch (err) { setMessage(err instanceof Error ? err.message : "Request failed."); }
    finally { setBusy(false); }
  };
  return <div className="auth-wrap"><Panel className="auth-panel">
    <div className="auth-icon"><LockKeyhole size={25} /></div><div className="eyebrow">SECURE WORKSPACE</div>
    <h1>{titles[mode]}</h1><p className="muted">Access your private research records.</p>
    <form onSubmit={(e) => void submit(e)} className="stack-form">
      {mode !== "reset" && <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>}
      {(mode === "login" || mode === "signup" || mode === "reset") && <label>Password<input type="password" required minLength={12} maxLength={72}
        value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} />
        <small>At least 12 characters.</small></label>}
      {mode === "reset" && <label>Reset token<input value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste token or use local session" /></label>}
      <button className="button button--primary" disabled={busy}>{busy ? "Working…" : titles[mode]}</button>
    </form>
    {message && <p className="notice" role="status">{message}</p>}
    <div className="auth-links">{mode !== "login" && <Link to="/login">Sign in</Link>}{mode !== "signup" && <Link to="/signup">Create account</Link>}
      {mode !== "forgot" && <Link to="/forgot">Forgot password</Link>}{mode === "forgot" && <Link to="/reset">Enter reset token</Link>}</div>
  </Panel></div>;
}

