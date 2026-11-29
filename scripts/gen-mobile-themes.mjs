#!/usr/bin/env node
// Writes mobile/src/themes.ts from the site's theme tokens.
// Reads client/src/index.css (base, foreground, danger, tones, mixes) and client/src/lib/prefs.ts (names, blurbs, swatches).
// Node only, no dependencies: OKLab mixing matches CSS `color-mix(in oklab, …)`, OKLCH math matches the tonal containers.
// Run: node scripts/gen-mobile-themes.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(join(root, "client/src/index.css"), "utf8");
const prefs = readFileSync(join(root, "client/src/lib/prefs.ts"), "utf8");
const toneIds = ["peacock", "basil", "blueberry", "grape", "flamingo", "tangerine", "banana", "sage", "lavender", "graphite"];

// ---- colour math -------------------------------------------------------------

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLinear = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

function hexToRgb(hex) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}

function rgbToOklab([r, g, b]) {
  const [lr, lg, lb] = [r, g, b].map(toLinear);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToLinear([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (lin) => lin.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

function oklabToHex(lab) {
  return (
    "#" +
    oklabToLinear(lab)
      .map((v) => Math.round(Math.min(1, Math.max(0, fromLinear(Math.min(1, Math.max(0, v))))) * 255))
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

const oklchToOklab = (L, C, h) => [L, C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)];

function toOklch(lab) {
  const C = Math.hypot(lab[1], lab[2]);
  const h = ((Math.atan2(lab[2], lab[1]) * 180) / Math.PI + 360) % 360;
  return [lab[0], C, h];
}

/** Parses `#hex` or `oklch(L C h)` into OKLab. */
function parse(value) {
  const v = value.trim();
  if (v.startsWith("#")) return rgbToOklab(hexToRgb(v));
  const m = v.match(/^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/);
  if (m) return oklchToOklab(Number(m[1]), Number(m[2]), Number(m[3]));
  throw new Error(`Unsupported colour: ${value}`);
}

/** `color-mix(in oklab, a p%, b)` */
const mix = (a, p, b) => a.map((v, i) => v * (p / 100) + b[i] * (1 - p / 100));

/** oklch(L min(c, maxC) h) of the fill, chroma reduced until it fits sRGB (as the browser maps it). */
function tonal(fill, L, maxC) {
  const [, c, h] = toOklch(fill);
  let lo = 0;
  let hi = Math.min(c, maxC);
  if (inGamut(oklabToLinear(oklchToOklab(L, hi, h)))) return oklabToHex(oklchToOklab(L, hi, h));
  for (let i = 0; i < 30; i += 1) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklabToLinear(oklchToOklab(L, mid, h)))) lo = mid;
    else hi = mid;
  }
  return oklabToHex(oklchToOklab(L, lo, h));
}

// ---- read index.css ------------------------------------------------------------

function blocks(selector) {
  const out = [];
  const re = new RegExp(`(^|\\n)([^{}\\n]*${selector.replace(/[[\]"]/g, (c) => `\\${c}`)}[^{}]*)\\{([^}]*)\\}`, "g");
  for (const m of css.matchAll(re)) {
    // Only plain theme selectors, not `[data-theme="x"] .foo`.
    const sels = m[2].split(",").map((s) => s.trim());
    if (sels.includes(selector)) out.push(m[3]);
  }
  return out;
}

function vars(selector) {
  const out = {};
  for (const body of blocks(selector)) {
    for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  }
  return out;
}

const common = vars("[data-theme]");

function resolve(token, local, env) {
  const raw = local[token] ?? common[token];
  if (raw == null) throw new Error(`Missing ${token}`);
  return evaluate(raw, local, env);
}

function evaluate(raw, local, env) {
  const v = raw.trim();
  const ref = v.match(/^var\((--[\w-]+)\)$/);
  if (ref) return env[ref[1]] ?? resolve(ref[1], local, env);
  const m = v.match(/^color-mix\(in oklab,\s*(.+?)\s+([\d.]+)%,\s*(.+)\)$/);
  if (m) return mix(evaluate(m[1], local, env), Number(m[2]), evaluate(m[3], local, env));
  return parse(v);
}

const themeRe = /\{\s*id:\s*"(\w+)",\s*name:\s*"([^"]+)",\s*dark:\s*(true|false),\s*blurb:\s*"([^"]+)",\s*swatch:\s*\[([^\]]+)\]\s*\}/g;
const themes = [...prefs.matchAll(themeRe)].map((m) => ({
  id: m[1],
  name: m[2],
  dark: m[3] === "true",
  blurb: m[4],
  swatch: m[5].split(",").map((s) => s.trim().replace(/"/g, "")),
}));
if (themes.length === 0) throw new Error("No themes found in prefs.ts");

const hex = (lab) => oklabToHex(lab);
const q = (s) => JSON.stringify(s);

let out = `// Generated by scripts/gen-mobile-themes.mjs from client/src/index.css and client/src/lib/prefs.ts.
// Do not hand-edit: change the site tokens, then run \`node scripts/gen-mobile-themes.mjs\`.
// input: field, switch-off and checkbox borders. container / onContainer: tonal subject card and its text (the bar stays fill).

export const themeIds = [${themes.map((t) => q(t.id)).join(",")}] as const;
export type ThemeId = (typeof themeIds)[number];

export const themeList: { id: ThemeId; name: string; dark: boolean; blurb: string; swatch: [string, string, string] }[] = [
${themes.map((t) => `  { id: ${q(t.id)}, name: ${q(t.name)}, dark: ${t.dark}, blurb: ${q(t.blurb)}, swatch: [${t.swatch.map(q).join(",")}] },`).join("\n")}
];

export const palettes = {
`;

for (const theme of themes) {
  const sel = `[data-theme="${theme.id}"]`;
  const local = theme.id === "dark" ? { ...vars(":root"), ...vars(sel) } : vars(sel);
  const env = {};
  for (const key of ["--base", "--base-foreground", "--danger"]) env[key] = resolve(key, local, env);
  env["--background"] = env["--base"];
  env["--foreground"] = env["--base-foreground"];
  const field = (token) => hex(resolve(token, local, env));
  const num = (token) => Number(local[token] ?? common[token]);
  const [cl, cc, ol, oc] = ["--container-l", "--container-c", "--on-container-l", "--on-container-c"].map(num);

  out += `  ${theme.id}: {
    bg: ${q(field("--base"))}, fg: ${q(field("--base-foreground"))}, card: ${q(field("--card"))}, muted: ${q(field("--muted"))}, mutedFg: ${q(field("--muted-foreground"))}, border: ${q(field("--border"))}, input: ${q(field("--input"))}, primary: ${q(field("--primary"))}, danger: ${q(field("--danger"))},
    tones: {
`;
  for (const tone of toneIds) {
    const fill = local[`--tone-${tone}`];
    const ink = local[`--ink-${tone}`];
    if (!fill || !ink) throw new Error(`Missing tone ${tone} in ${theme.id}`);
    const lab = parse(fill);
    out += `      ${tone}: { fill: ${q(fill.toLowerCase())}, ink: ${q(ink.toLowerCase())}, container: ${q(tonal(lab, cl, cc))}, onContainer: ${q(tonal(lab, ol, oc))} },\n`;
  }
  out += `    },
  },
`;
}

out += `} as const;
`;

writeFileSync(join(root, "mobile/src/themes.ts"), out);
console.log(`Wrote mobile/src/themes.ts (${themes.length} themes)`);
