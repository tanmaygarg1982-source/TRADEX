import { useEffect, useState } from "react";
import { useLocation, useOutlet } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ApiError, getHealth, refreshSession, request } from "../../lib/api";
import { useAuthStore } from "../../stores/authStore";
import { CommandPalette } from "../terminal/CommandPalette";
import { PointerGlow } from "../terminal/PointerGlow";
import { notify, Toast } from "../terminal/Shared";
import { useMarketStore } from "../../stores/marketStore";
import { useUiStore } from "../../stores/uiStore";
import { Navbar } from "./Navbar";
import { Footer } from "./Footer";

export function AppLayout() {
  const { theme, accent, reducedEffects } = useUiStore();
  const { refreshKey, setOnline, setOffline } = useMarketStore();
  const location = useLocation();
  const outlet = useOutlet();
  const [searchOpen, setSearchOpen] = useState(false);
  const token = useAuthStore((s) => s.token);

  useEffect(() => {
    let hasSession = false;
    try { hasSession = localStorage.getItem("tradex-has-session") === "1"; } catch { /* Storage is optional. */ }
    if (hasSession) void refreshSession();
    else useAuthStore.getState().setReady();
  }, []);

  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault(); setSearchOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    const seen = new Set<number>();
    const poll = async () => {
      try {
        await request("/alerts");
        const rows = await request<{ id: number; message: string; read: boolean }[]>("/notifications");
        if (!alive) return;
        rows.filter((r) => !r.read && !seen.has(r.id)).forEach((r) => { seen.add(r.id); notify(r.message); });
      } catch { /* The next poll retries when the API is available. */ }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 60000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [token]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.accent = accent;
    document.documentElement.dataset.reducedEffects = String(reducedEffects);
  }, [theme, accent, reducedEffects]);

  useEffect(() => {
    let disposed = false;
    let active: AbortController | undefined;
    const refresh = async () => {
      active?.abort();
      const controller = new AbortController();
      active = controller;
      const timeout = window.setTimeout(() => controller.abort(), 6000);
      try {
        const health = await getHealth(controller.signal);
        if (!disposed && active === controller) setOnline(health);
      } catch (error) {
        if (!disposed && active === controller) {
          setOffline(error instanceof ApiError ? error.message : "Cannot reach the API. Check that the backend is running.");
        }
      } finally {
        window.clearTimeout(timeout);
      }
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 30000);
    return () => {
      disposed = true;
      active?.abort();
      window.clearInterval(interval);
    };
  }, [refreshKey, setOnline, setOffline]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (location.hash) {
        document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
      } else {
        window.scrollTo({ top: 0, behavior: "auto" });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location]);

  return (
    <div className="app-frame">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <div className="ambient-field" aria-hidden="true" />
      <Navbar openSearch={() => setSearchOpen(true)} />
      <main id="main-content">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={location.pathname} initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            exit={{ opacity: 0 }} transition={{ duration: reducedEffects || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : .14 }}>
            {outlet}
          </motion.div>
        </AnimatePresence>
      </main>
      <Footer />
      {searchOpen && <CommandPalette onClose={() => setSearchOpen(false)} />}
      <Toast />
      <PointerGlow />
    </div>
  );
}
