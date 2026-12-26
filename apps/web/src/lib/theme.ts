import { useEffect } from "react";

/**
 * Visual identity. Tanafos has its own (lapis and gold, after the pigments of
 * illuminated mushafs); each organization may replace the two colours, the two
 * typefaces and the corner radius. Everything else — containers, outlines,
 * surfaces, the sidebar's ink — is derived here from those five choices and
 * written to CSS variables that Tailwind's colour tokens read.
 */

export type FontKey =
  | "reem-kufi"
  | "el-messiri"
  | "aref-ruqaa"
  | "amiri"
  | "noto-naskh"
  | "plex-arabic"
  | "tajawal"
  | "cairo"
  | "noto-kufi"
  | "readex"
  | "almarai";

export type RadiusKey = "sharp" | "soft" | "round";

export interface OrgTheme {
  primary?: string;
  accent?: string;
  headingFont?: FontKey;
  bodyFont?: FontKey;
  radius?: RadiusKey;
}

export const DEFAULT_THEME: Required<OrgTheme> = {
  primary: "#24389c",
  accent: "#c2891a",
  headingFont: "reem-kufi",
  bodyFont: "plex-arabic",
  radius: "soft",
};

interface FontSpec {
  label: string;
  family: string;
  /** Google Fonts `family=` value. */
  google: string;
  fallback: "serif" | "sans-serif";
}

export const FONTS: Record<FontKey, FontSpec> = {
  "reem-kufi": {
    label: "ريم كوفي",
    family: "Reem Kufi",
    google: "Reem+Kufi:wght@400..700",
    fallback: "sans-serif",
  },
  "el-messiri": {
    label: "المسيري",
    family: "El Messiri",
    google: "El+Messiri:wght@400..700",
    fallback: "sans-serif",
  },
  "aref-ruqaa": {
    label: "عارف رقعة",
    family: "Aref Ruqaa",
    google: "Aref+Ruqaa:wght@400;700",
    fallback: "serif",
  },
  amiri: {
    label: "أميري",
    family: "Amiri",
    google: "Amiri:wght@400;700",
    fallback: "serif",
  },
  "noto-naskh": {
    label: "نوتو نسخ",
    family: "Noto Naskh Arabic",
    google: "Noto+Naskh+Arabic:wght@400..700",
    fallback: "serif",
  },
  "plex-arabic": {
    label: "آي بي إم بلكس",
    family: "IBM Plex Sans Arabic",
    google: "IBM+Plex+Sans+Arabic:wght@400;500;600;700",
    fallback: "sans-serif",
  },
  tajawal: {
    label: "تجوّل",
    family: "Tajawal",
    google: "Tajawal:wght@400;500;700",
    fallback: "sans-serif",
  },
  cairo: {
    label: "القاهرة",
    family: "Cairo",
    google: "Cairo:wght@400..700",
    fallback: "sans-serif",
  },
  "noto-kufi": {
    label: "نوتو كوفي",
    family: "Noto Kufi Arabic",
    google: "Noto+Kufi+Arabic:wght@400..700",
    fallback: "sans-serif",
  },
  readex: {
    label: "ريدكس برو",
    family: "Readex Pro",
    google: "Readex+Pro:wght@400..700",
    fallback: "sans-serif",
  },
  almarai: {
    label: "المراعي",
    family: "Almarai",
    google: "Almarai:wght@400;700;800",
    fallback: "sans-serif",
  },
};

export const FONT_KEYS = Object.keys(FONTS) as FontKey[];

export const RADII: Record<RadiusKey, { label: string; scale: number }> = {
  sharp: { label: "حادّة", scale: 0.3 },
  soft: { label: "ناعمة", scale: 1 },
  round: { label: "مستديرة", scale: 1.7 },
};

/** A handful of starting points offered in the identity editor. */
export const PRESETS: Array<{ name: string; primary: string; accent: string }> = [
  { name: "لازورد", primary: "#24389c", accent: "#c2891a" },
  { name: "زمرّد", primary: "#006b33", accent: "#b8892b" },
  { name: "عنّابي", primary: "#7a1f3d", accent: "#c79a3a" },
  { name: "فيروزي", primary: "#0b6b73", accent: "#d9822b" },
  { name: "بنفسجي", primary: "#4b2e83", accent: "#d4a017" },
  { name: "فحمي", primary: "#28323c", accent: "#d05a2b" },
];

// ─────────────────────────── colour maths ───────────────────────────

type Rgb = [number, number, number];

const HEX = /^#[0-9a-fA-F]{6}$/;

export function isHex(value: string | undefined | null): value is string {
  return typeof value === "string" && HEX.test(value);
}

function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l * 100];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [(h * 60 + 360) % 360, s * 100, l * 100];
}

function hsl(h: number, s: number, l: number): Rgb {
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n: number) =>
    ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
function luminance([r, g, b]: Rgb): number {
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** White text unless the fill is light enough that dark text reads better. */
function prefersDarkText(fill: Rgb): boolean {
  return luminance(fill) > 0.36;
}

const WHITE: Rgb = [255, 255, 255];

/** The full token set for a primary + accent pair. */
export function buildPalette(primaryHex: string, accentHex: string): Record<string, Rgb> {
  const primary = hexToRgb(primaryHex);
  const [h, s, l] = rgbToHsl(primary);
  const lightPrimary = prefersDarkText(primary);
  const onPrimary: Rgb = lightPrimary ? hsl(h, 35, 10) : WHITE;

  const accent = hexToRgb(accentHex);
  const [ah, as] = rgbToHsl(accent);

  // Neutrals carry a whisper of the primary hue so greys sit with the brand.
  const n = (sat: number, light: number): Rgb => hsl(h, Math.min(sat, s), light);

  return {
    primary,
    "on-primary": onPrimary,
    "primary-container": hsl(h, s, lightPrimary ? l - 8 : l + 8),
    "on-primary-container": lightPrimary ? hsl(h, 35, 10) : hsl(h, 70, 97),
    "primary-fixed": hsl(h, Math.min(s, 75), 91),
    "primary-fixed-dim": hsl(h, Math.min(s, 65), 79),
    "on-primary-fixed": hsl(h, Math.min(s, 80), 13),
    "on-primary-fixed-variant": hsl(h, Math.min(s, 70), 26),
    "inverse-primary": hsl(h, Math.min(s, 75), 74),
    "surface-tint": primary,

    accent,
    "on-accent": prefersDarkText(accent) ? hsl(ah, 40, 10) : WHITE,
    "accent-container": hsl(ah, Math.min(as, 85), 91),
    "on-accent-container": hsl(ah, Math.min(as, 80), 22),

    // The sidebar: the primary hue taken down to near-black.
    ink: hsl(h, Math.min(s, 50), 12),
    "on-ink": hsl(h, 30, 95),

    secondary: n(5, 37),
    "on-secondary": WHITE,
    "secondary-container": n(8, 89),
    "on-secondary-container": n(6, 36),
    "secondary-fixed": n(8, 90),
    "secondary-fixed-dim": n(6, 79),
    "on-secondary-fixed": n(8, 11),
    "on-secondary-fixed-variant": n(6, 28),

    tertiary: n(4, 36),
    "on-tertiary": WHITE,
    "tertiary-container": n(3, 45),
    "on-tertiary-container": n(10, 98),
    "tertiary-fixed": n(8, 88),
    "tertiary-fixed-dim": n(5, 77),
    "on-tertiary-fixed": n(6, 10),
    "on-tertiary-fixed-variant": n(4, 27),

    background: n(16, 97.5),
    "on-background": n(16, 11),
    surface: n(16, 97.5),
    "surface-bright": n(16, 98.5),
    "surface-dim": n(9, 86),
    "surface-variant": n(11, 90),
    "surface-container-lowest": WHITE,
    "surface-container-low": n(13, 96),
    "surface-container": n(12, 94),
    "surface-container-high": n(11, 92),
    "surface-container-highest": n(11, 89.5),
    "on-surface": n(16, 11),
    "on-surface-variant": n(10, 31),
    "inverse-surface": n(12, 18),
    "inverse-on-surface": n(12, 95),
    outline: n(8, 47),
    "outline-variant": n(13, 83),

    error: [186, 26, 26],
    "on-error": WHITE,
    "error-container": [255, 218, 214],
    "on-error-container": [147, 0, 10],
  };
}

// ─────────────────────────── applying ───────────────────────────

export function resolveTheme(theme: OrgTheme | null | undefined): Required<OrgTheme> {
  const t = theme ?? {};
  return {
    primary: isHex(t.primary) ? t.primary : DEFAULT_THEME.primary,
    accent: isHex(t.accent) ? t.accent : DEFAULT_THEME.accent,
    headingFont:
      t.headingFont && FONTS[t.headingFont] ? t.headingFont : DEFAULT_THEME.headingFont,
    bodyFont: t.bodyFont && FONTS[t.bodyFont] ? t.bodyFont : DEFAULT_THEME.bodyFont,
    radius: t.radius && RADII[t.radius] ? t.radius : DEFAULT_THEME.radius,
  };
}

const loadedFonts = new Set<FontKey>([
  // Preloaded by index.html.
  DEFAULT_THEME.headingFont,
  DEFAULT_THEME.bodyFont,
  "amiri",
]);

/** Inject the Google Fonts stylesheet for a face the first time it is needed. */
export function ensureFont(key: FontKey): void {
  if (loadedFonts.has(key)) return;
  loadedFonts.add(key);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${FONTS[key].google}&display=swap`;
  document.head.appendChild(link);
}

export function fontStack(key: FontKey): string {
  const font = FONTS[key];
  return `"${font.family}", ${font.fallback === "serif" ? '"Amiri", serif' : "system-ui, sans-serif"}`;
}

/** The CSS variables for a theme — also used to scope a live preview. */
export function themeVariables(theme: OrgTheme | null | undefined): Record<string, string> {
  const t = resolveTheme(theme);
  const variables: Record<string, string> = {};
  for (const [name, rgb] of Object.entries(buildPalette(t.primary, t.accent))) {
    variables[`--c-${name}`] = rgb.join(" ");
  }
  variables["--font-heading"] = fontStack(t.headingFont);
  variables["--font-body"] = fontStack(t.bodyFont);
  variables["--radius-scale"] = String(RADII[t.radius].scale);
  return variables;
}

const CACHE_KEY = "tanafos.theme";

/** Paint the whole document with a theme (`null` = Tanafos's own). */
export function applyTheme(theme: OrgTheme | null | undefined): void {
  const t = resolveTheme(theme);
  ensureFont(t.headingFont);
  ensureFont(t.bodyFont);
  const style = document.documentElement.style;
  for (const [name, value] of Object.entries(themeVariables(t))) {
    style.setProperty(name, value);
  }
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", t.primary);
  try {
    if (theme) localStorage.setItem(CACHE_KEY, JSON.stringify(t));
    else localStorage.removeItem(CACHE_KEY);
  } catch {
    // Storage may be unavailable (private mode); the theme still applies.
  }
}

/**
 * Called once before first paint: restore the last theme so a reload inside an
 * organization does not flash Tanafos's colours first.
 */
export function bootTheme(): void {
  let cached: OrgTheme | null = null;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    cached = raw ? (JSON.parse(raw) as OrgTheme) : null;
  } catch {
    cached = null;
  }
  applyTheme(cached);
}

/**
 * Dress the app in a theme for as long as the caller is mounted.
 * `undefined` means "not known yet" and leaves the current look alone;
 * `null` means "no organization" and restores Tanafos's own.
 */
export function useApplyTheme(theme: OrgTheme | null | undefined): void {
  const key = theme === undefined ? undefined : JSON.stringify(theme);
  useEffect(() => {
    if (key === undefined) return;
    applyTheme(JSON.parse(key) as OrgTheme | null);
  }, [key]);
}
