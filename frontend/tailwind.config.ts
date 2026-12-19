import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "var(--canvas)",
        surface: "var(--surface)",
        ink: "var(--ink)",
        muted: "var(--muted)",
        accent: "rgb(var(--accent-rgb) / <alpha-value>)",
        profit: "#00f5a0",
        loss: "#ff3d6e",
        electric: "#3d7bff",
        violet: "#8b5cf6",
        gold: "#ffc857",
      },
      fontFamily: {
        display: ["Space Grotesk", "sans-serif"],
        sans: ["Inter", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
      borderRadius: { panel: "20px" },
    },
  },
  plugins: [],
} satisfies Config;
