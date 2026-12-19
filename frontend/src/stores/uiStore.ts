import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Theme = "dark" | "light";
export type Accent = "emerald" | "blue" | "violet" | "gold";

interface UiState {
  theme: Theme;
  accent: Accent;
  reducedEffects: boolean;
  setTheme: (theme: Theme) => void;
  setAccent: (accent: Accent) => void;
  setReducedEffects: (enabled: boolean) => void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      theme: "dark",
      accent: "emerald",
      reducedEffects: false,
      setTheme: (theme) => set({ theme }),
      setAccent: (accent) => set({ accent }),
      setReducedEffects: (reducedEffects) => set({ reducedEffects }),
    }),
    {
      name: "tradex-appearance",
      partialize: ({ theme, accent, reducedEffects }) => ({ theme, accent, reducedEffects }),
    },
  ),
);
