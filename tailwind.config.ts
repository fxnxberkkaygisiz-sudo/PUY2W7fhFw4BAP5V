import type { Config } from "tailwindcss";

// Palet: Deep Cobalt marka; anlam renkleri her ekranda aynı (tasarım prototipinden taşındı).
const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"] },
      colors: {
        brand: "#144B69",
        canvas: "#f6f6f7",
        line: "#e6e7ea",
        ink: "#16181d",
        mute: "#666b75",
        up: "#157a38",
        down: "#bd2a2a",
        warn: "#a35800",
        info: "#2f5fd0",
      },
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "pop-in": {
          from: { opacity: "0", transform: "translateY(8px) scale(.98)" },
          to: { opacity: "1", transform: "none" },
        },
      },
      animation: {
        "fade-in": "fade-in 150ms ease-out",
        "pop-in": "pop-in 180ms cubic-bezier(.16,1,.3,1)",
      },
    },
  },
  plugins: [],
};

export default config;
