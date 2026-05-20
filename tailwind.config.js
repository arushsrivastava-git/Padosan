/** @type {import('tailwindcss').Config} */
const config = {
  content: [
    "./apps/**/*.{js,jsx,ts,tsx}",
    "./packages/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        /**
         * Warm Minimalism palette — organic alabaster & cream foundation
         * with a single burnt-sienna accent.
         *
         * 95 % of surfaces live in the cream/sand/alabaster spectrum.
         * `brand-primary` (#B55A2A) is the sole interactive accent: CTAs,
         * active states, focus rings.  `accent-warm` (#C87D2F) is reserved
         * exclusively for ALERT-type posts (deep amber, semantic continuity).
         * `clay` (#9B3C1A) is used only for error / destructive states.
         */
        "app-bg":         "#F5EFE8",
        "surface":        "#FDFAF6",
        "surface-raised": "#EDE5D8",
        "brand-primary":  "#B55A2A",
        "accent-warm":    "#C87D2F",
        "text-main":      "#1C0F07",
        "text-sub":       "#87735C",
        /** Utility aliases for Tailwind's color-class grammar */
        main: "#1C0F07",
        sub:  "#87735C",
        clay: "#9B3C1A",
      },
      fontFamily: {
        sans:  ["var(--font-plus-jakarta-sans)", "ui-sans-serif", "system-ui", "-apple-system", "sans-serif"],
        serif: ["var(--font-dm-serif)", "Georgia", "Times New Roman", "serif"],
      },
    },
  },
  plugins: [],
};

export default config;
