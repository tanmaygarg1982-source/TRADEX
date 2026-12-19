import { useCallback, useEffect, useState } from "react";
import { apiGet } from "./api";

export function useResource<T>(path: string | null, interval = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(Boolean(path));
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((v) => v + 1), []);
  useEffect(() => {
    if (!path) { setData(null); setLoading(false); setError(""); return; }
    const controller = new AbortController();
    let alive = true;
    setLoading(true); setError(""); setData(null);
    const load = async () => {
      try {
        const result = await apiGet<T>(path, controller.signal);
        if (alive) { setData(result); setError(""); }
      } catch (e) {
        if (alive && !controller.signal.aborted) setError(e instanceof Error ? e.message : "Request failed.");
      } finally { if (alive) setLoading(false); }
    };
    void load();
    const timer = interval ? window.setInterval(() => void load(), interval) : undefined;
    return () => { alive = false; controller.abort(); if (timer) window.clearInterval(timer); };
  }, [path, interval, revision]);
  return { data, error, loading, reload };
}

