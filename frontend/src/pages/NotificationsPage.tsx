import { useResource } from "../lib/useResource";
import { request } from "../lib/api";
import { RequireAccount } from "../components/terminal/Records";
import { DataState, notify, PageHeading, Panel } from "../components/terminal/Shared";

interface Notice { id: number; message: string; read: boolean; created_at: string }
function Notifications() {
  const { data, loading, error, reload } = useResource<Notice[]>("/notifications", 60000);
  const read = async (id: number) => {
    try { await request("/notifications/" + id + "/read", "PUT"); reload(); } catch (e) { notify(String(e)); }
  };
  return <Panel title="Notification center"><DataState loading={loading} error={error} />
    {data?.map((n) => <div className="record-line" key={n.id}><div><b>{n.message}</b><small>{new Date(n.created_at).toLocaleString("en-IN")}</small></div>
      {n.read ? <span className="muted">Read</span> : <button className="chip" onClick={() => void read(n.id)}>Mark read</button>}</div>)}
    {data?.length === 0 && <p className="muted">No notifications yet. Create an alert in your workspace.</p>}</Panel>;
}
export default function NotificationsPage() {
  return <div className="page-wrap terminal-page"><PageHeading eyebrow="ACTIVITY" title="Notifications" description="Review triggered price alerts." />
    <RequireAccount><Notifications /></RequireAccount></div>;
}

