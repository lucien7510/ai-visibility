import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0F172A",
        "ink-soft": "#475569",
        sub: "#64748B",
        muted: "#F1F4F9",
        line: "#E4E9F0",
        "line-strong": "#D3DBE6",
        canvas: "#F6F8FB",
        brand: {
          DEFAULT: "#1F4FD8",
          soft: "#EDF2FE",
          deep: "#16389B",
        },
        rise: "#D92D20",
        fall: "#0E9F6E",
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "PingFang SC",
          "Hiragino Sans GB",
          "Microsoft YaHei",
          "sans-serif",
        ],
        num: ["SF Mono", "Menlo", "Consolas", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(15,23,42,0.04), 0 1px 3px rgba(15,23,42,0.03)",
        "card-hover": "0 4px 12px rgba(15,23,42,0.06), 0 1px 3px rgba(15,23,42,0.04)",
        pop: "0 12px 32px rgba(15,23,42,0.12)",
      },
      transitionTimingFunction: {
        smooth: "cubic-bezier(0.4, 0, 0.2, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
