import { create } from "zustand";
import type { HealthResponse } from "../lib/api";

interface ConnectionState {
  status: "checking" | "online" | "offline";
  health: HealthResponse | null;
  error: string | null;
  refreshKey: number;
  setOnline: (health: HealthResponse) => void;
  setOffline: (error: string) => void;
  requestRefresh: () => void;
}

export const useMarketStore = create<ConnectionState>((set) => ({
  status: "checking",
  health: null,
  error: null,
  refreshKey: 0,
  setOnline: (health) => set({ status: "online", health, error: null }),
  setOffline: (error) => set({ status: "offline", health: null, error }),
  requestRefresh: () => set((state) => ({ status: "checking", error: null, refreshKey: state.refreshKey + 1 })),
}));
