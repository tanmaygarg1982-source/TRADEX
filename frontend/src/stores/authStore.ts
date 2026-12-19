import { create } from "zustand";

interface AuthState {
  token: string | null; email: string | null; ready: boolean;
  setSession: (token: string, email: string) => void;
  clear: () => void; setReady: () => void;
}
export const useAuthStore = create<AuthState>((set) => ({
  token: null, email: null, ready: false,
  setSession: (token, email) => {
    try { localStorage.setItem("tradex-has-session", "1"); } catch { /* Storage is optional. */ }
    set({ token, email, ready: true });
  },
  clear: () => {
    try { localStorage.removeItem("tradex-has-session"); } catch { /* Storage is optional. */ }
    set({ token: null, email: null, ready: true });
  },
  setReady: () => set({ ready: true }),
}));

