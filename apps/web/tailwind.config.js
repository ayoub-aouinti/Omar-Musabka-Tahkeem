/**
 * Every colour is a CSS variable holding an `R G B` triplet, written at runtime
 * by `src/lib/theme.ts` from the current organization's identity (or Tanafos's
 * own when there is none). Tailwind only knows the token names, so a class like
 * `bg-primary/10` keeps working whatever the association's colours are.
 */
const TOKENS = [
  "primary",
  "on-primary",
  "primary-container",
  "on-primary-container",
  "primary-fixed",
  "primary-fixed-dim",
  "on-primary-fixed",
  "on-primary-fixed-variant",
  "inverse-primary",
  "surface-tint",
  "accent",
  "on-accent",
  "accent-container",
  "on-accent-container",
  "ink",
  "on-ink",
  "secondary",
  "on-secondary",
  "secondary-container",
  "on-secondary-container",
  "secondary-fixed",
  "secondary-fixed-dim",
  "on-secondary-fixed",
  "on-secondary-fixed-variant",
  "tertiary",
  "on-tertiary",
  "tertiary-container",
  "on-tertiary-container",
  "tertiary-fixed",
  "tertiary-fixed-dim",
  "on-tertiary-fixed",
  "on-tertiary-fixed-variant",
  "background",
  "on-background",
  "surface",
  "surface-bright",
  "surface-dim",
  "surface-variant",
  "surface-container-lowest",
  "surface-container-low",
  "surface-container",
  "surface-container-high",
  "surface-container-highest",
  "on-surface",
  "on-surface-variant",
  "inverse-surface",
  "inverse-on-surface",
  "outline",
  "outline-variant",
  "error",
  "on-error",
  "error-container",
  "on-error-container",
];

const colors = Object.fromEntries(
  TOKENS.map((name) => [name, `rgb(var(--c-${name}) / <alpha-value>)`]),
);

const HEADING = ["var(--font-heading)", "Reem Kufi", "system-ui", "sans-serif"];
const BODY = ["var(--font-body)", "IBM Plex Sans Arabic", "system-ui", "sans-serif"];
const radius = (rem) => `calc(${rem}rem * var(--radius-scale, 1))`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors,
      // NB: in this project `rounded-full` is the control radius (buttons,
      // inputs' siblings), not a circle. Use `rounded-pill` for true pills.
      borderRadius: {
        DEFAULT: radius(0.2),
        lg: radius(0.4),
        xl: radius(0.7),
        "2xl": radius(1),
        full: radius(0.8),
        pill: "9999px",
      },
      spacing: {
        unit: "4px",
        "gutter-md": "16px",
        "margin-lg": "32px",
        "container-padding": "24px",
      },
      fontFamily: {
        "arabic-display": HEADING,
        "arabic-body": BODY,
        mushaf: ["UthmanicQaloun", "Amiri", "serif"],
        "headline-md": HEADING,
        "headline-lg": HEADING,
        "display-lg": HEADING,
        "body-md": BODY,
        "body-lg": BODY,
        "label-md": BODY,
      },
    },
  },
  plugins: [],
};
