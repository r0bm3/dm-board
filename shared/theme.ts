// The look of the board: light or dark, four colours per mode, an optional background
// image. Kept in the settings table and turned into CSS here, so the server (for the
// first paint, /api/theme.css) and the browser (live preview) produce the same rules.
import { z } from "zod";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const colors = z.object({ accent: hex.optional(), background: hex.optional(), panel: hex.optional(), text: hex.optional() }).strict();
export const themeSchema = z.object({
  mode: z.enum(["dark", "light", "system"]),
  dark: colors,
  light: colors,
  image: z.object({
    id: z.number().int().positive().nullable(),
    dim: z.number().int().min(0).max(95),      // how much of the background colour is laid over the image, in percent
    blur: z.number().int().min(0).max(30),     // pixels
    panels: z.number().int().min(20).max(100), // opacity of panels and the sidebar over the image, in percent
  }).strict(),
}).strict();
export type Theme = z.infer<typeof themeSchema>;
export type ThemeColors = z.infer<typeof colors>;
export type ThemeMode = "dark" | "light";
export const COLOR_KEYS = ["accent", "background", "panel", "text"] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];

export const DEFAULT_THEME: Theme = { mode: "dark", dark: {}, light: {}, image: { id: null, dim: 60, blur: 0, panels: 85 } };

/** What a mode looks like when nothing is overridden. */
export const BASE_COLORS: Record<ThemeMode, Required<ThemeColors>> = {
  dark: { accent: "#f18627", background: "#141210", panel: "#1b1816", text: "#eae3d7" },
  light: { accent: "#b4560c", background: "#f3eee6", panel: "#fcfaf6", text: "#2a231c" },
};

export const PRESETS: { id: string; label: string; dark: ThemeColors; light: ThemeColors }[] = [
  { id: "ember", label: "Ember (default)", dark: {}, light: {} },
  { id: "moss", label: "Moss",
    dark: { accent: "#8fbf6a", background: "#0d120e", panel: "#131a14", text: "#dfe6d8" },
    light: { accent: "#3c7a36", background: "#edf2e8", panel: "#f9fbf6", text: "#1b2419" } },
  { id: "blood-moon", label: "Blood Moon",
    dark: { accent: "#e5484d", background: "#120b0c", panel: "#1a1012", text: "#ecdcd9" },
    light: { accent: "#b42331", background: "#f5eceb", panel: "#fdf8f7", text: "#2a1416" } },
  { id: "arcane", label: "Arcane",
    dark: { accent: "#a78bfa", background: "#0e0c16", panel: "#15121f", text: "#e2def2" },
    light: { accent: "#6a3fcf", background: "#efedf8", panel: "#faf9fd", text: "#1c1830" } },
  { id: "frost", label: "Frost",
    dark: { accent: "#5cc8e8", background: "#0a1014", panel: "#10181d", text: "#d9e6ec" },
    light: { accent: "#0e7a9f", background: "#e9f1f4", panel: "#f7fbfc", text: "#12222a" } },
  { id: "parchment", label: "Parchment",
    dark: { accent: "#d4a24c", background: "#14110b", panel: "#1c1810", text: "#eadfc8" },
    light: { accent: "#87550f", background: "#eee4cf", panel: "#f8f1e0", text: "#2b2114" } },
];

type RGB = [number, number, number];
const rgb = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
const mix = (a: RGB, b: RGB, k: number): RGB => a.map((v, i) => v + (b[i] - v) * k) as RGB;
const BLACK: RGB = [0, 0, 0], WHITE: RGB = [255, 255, 255];
const luminance = (c: RGB) => {
  const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => { const x = luminance(rgb(a)), y = luminance(rgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** "H S% L%", the form the stylesheet's variables use. */
const hsl = (c: RGB) => {
  const [r, g, b] = c.map((v) => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  let h = 0, s = 0;
  if (d > 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  const n = (v: number) => String(Math.round(v * 10) / 10);
  return `${n(h)} ${n(s * 100)}% ${n(l * 100)}%`;
};

export const colorsFor = (theme: Theme, mode: ThemeMode): Required<ThemeColors> => ({ ...BASE_COLORS[mode], ...theme[mode] });

/** Every colour variable of the stylesheet, worked out from the four colours of a mode. */
function variables(mode: ThemeMode, c: Required<ThemeColors>): string {
  const dark = mode === "dark";
  const A = rgb(c.accent), B = rgb(c.background), P = rgb(c.panel), T = rgb(c.text);
  const ink = mix(A, BLACK, 0.88), paper = mix(A, WHITE, 0.95);
  const onAccent = luminance(A) > 0.2 ? ink : paper; // dark lettering on a bright highlight, light on a deep one
  const side = mix(B, BLACK, dark ? 0.2 : 0.035);
  const v: Record<string, string> = {
    background: hsl(B), foreground: hsl(T),
    card: hsl(P), "card-foreground": hsl(T), "card-border": hsl(mix(P, T, 0.08)),
    border: hsl(mix(P, T, 0.11)), input: hsl(mix(P, T, 0.17)),
    popover: hsl(dark ? mix(P, T, 0.025) : P), "popover-foreground": hsl(T), "popover-border": hsl(mix(P, T, 0.13)),
    muted: hsl(mix(P, T, 0.05)), "muted-foreground": hsl(mix(T, B, 0.36)),
    secondary: hsl(mix(P, T, 0.08)), "secondary-foreground": hsl(T),
    accent: hsl(mix(P, T, 0.08)), "accent-foreground": hsl(T),
    primary: hsl(A), "primary-foreground": hsl(onAccent), ring: hsl(A), "chart-1": hsl(A),
    sidebar: hsl(side), "sidebar-foreground": hsl(mix(T, B, 0.08)), "sidebar-border": hsl(mix(side, T, 0.09)),
    "sidebar-accent": hsl(mix(side, T, 0.1)), "sidebar-accent-foreground": hsl(T),
    "sidebar-primary": hsl(A), "sidebar-primary-foreground": hsl(onAccent), "sidebar-ring": hsl(A),
    destructive: dark ? "0 68% 48%" : "0 72% 44%", "destructive-foreground": dark ? "38 40% 96%" : "0 0% 100%",
    "button-outline": dark ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.1)",
    "badge-outline": dark ? "rgba(255, 255, 255, 0.05)" : "rgba(0, 0, 0, 0.05)",
    "opaque-button-border-intensity": dark ? "9" : "-8",
    "elevate-1": dark ? "rgba(255, 255, 255, 0.04)" : "rgba(0, 0, 0, 0.035)",
    "elevate-2": dark ? "rgba(255, 255, 255, 0.09)" : "rgba(0, 0, 0, 0.08)",
  };
  return Object.entries(v).map(([k, x]) => `--${k}:${x};`).join("") + `color-scheme:${mode};`;
}

const block = (theme: Theme, mode: ThemeMode) => {
  // Dark with nothing overridden is the stylesheet as shipped.
  if (mode === "dark" && !COLOR_KEYS.some((k) => theme.dark[k])) return "color-scheme:dark;";
  return variables(mode, colorsFor(theme, mode));
};

/**
 * The theme as CSS. `html:root` outranks the stylesheet's own `:root` and `.dark`, so
 * the order in which the two are loaded does not matter. Colours are validated hex and
 * the numbers are clamped by the schema, so nothing free-form reaches the output.
 */
export function themeCss(input: unknown, imageUrl: (id: number) => string): string {
  const parsed = themeSchema.safeParse(input);
  const theme = parsed.success ? parsed.data : DEFAULT_THEME;
  let css = theme.mode === "system"
    ? `html:root{${block(theme, "dark")}}@media (prefers-color-scheme: light){html:root{${block(theme, "light")}}}`
    : `html:root{${block(theme, theme.mode)}}`;
  // The player page and the table display put the map on black, so they keep the dark colours.
  if (theme.mode !== "dark") css += `html:root .always-dark{${variables("dark", colorsFor(theme, "dark"))}}`;
  const { id, dim, blur, panels } = theme.image;
  if (id) {
    const url = imageUrl(id).replace(/["\\\n\r]/g, "");
    css +=
      `html:root .app-shell{position:relative;isolation:isolate;background-color:transparent;}` +
      `html:root .app-shell::before{content:"";position:absolute;inset:-${blur * 2}px;z-index:-2;background:url("${url}") center/cover no-repeat;${blur ? `filter:blur(${blur}px);` : ""}}` +
      `html:root .app-shell::after{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background-color:hsl(var(--background) / ${dim / 100});}` +
      `html:root .app-shell > aside{background-color:hsl(var(--sidebar) / ${panels / 100});}` +
      `html:root .app-shell .bg-card{background-color:hsl(var(--card) / ${panels / 100});}`;
  }
  return css;
}
