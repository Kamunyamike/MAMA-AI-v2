import type { Config } from "tailwindcss";

/* Design tokens live as CSS variables in app/globals.css (light + dark); Tailwind maps names to them. */
const v = (n: string) => `rgb(var(--${n}) / <alpha-value>)`;
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  darkMode: ["class", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: v("ink"), 2: v("ink-2"), 3: v("ink-3") },
        bg: v("bg"), surface: { DEFAULT: v("surface"), 2: v("surface-2") }, line: v("line"),
        accent: { DEFAULT: v("accent"), soft: v("accent-soft"), ink: v("accent-ink") },
        ochre: v("ochre"),
        ok: { DEFAULT: v("ok"), soft: v("ok-soft") }, warn: { DEFAULT: v("warn"), soft: v("warn-soft") },
        crit: { DEFAULT: v("crit"), soft: v("crit-soft") }, console: "#0b1114",
      },
      fontFamily: {
        sans: ["var(--font-body)"], display: ["var(--font-display)"], mono: ["var(--font-mono)"],
      },
      borderRadius: { card: "10px" },
    },
  },
  plugins: [],
};
export default config;
