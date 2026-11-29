import { createContext, useContext } from "react";
import type { TextStyle } from "react-native";
import type { DisplayStatus } from "@shared/types.ts";
import { toneFor } from "@web/calendarTone.ts";
import { palettes, themeList, type ThemeId } from "./themes";
import { defaultLook, type Look } from "./prefs";

export function buildTheme(look: Look) {
  const palette = palettes[look.theme];
  const meta = themeList.find((item) => item.id === look.theme)!;
  return { ...palette, id: look.theme as ThemeId, isDark: meta.dark, look };
}

export type Theme = ReturnType<typeof buildTheme>;

export const LookContext = createContext<{ theme: Theme; setLook: (next: Partial<Look>) => void }>({
  theme: buildTheme(defaultLook),
  setLook: () => undefined,
});

export function useLook() {
  return useContext(LookContext);
}

/** `color-mix(in oklab, colour N%, transparent)` as hex with alpha. */
export function tint(hex: string, alpha = 0.16) {
  return `${hex.slice(0, 7)}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`;
}


/**
 * The site's `.cal-chip` in three modes (client/src/index.css):
 * colours on = tonal container (`container`/`onContainer` from themes.ts) + 3px bar in the full fill; bold = solid tone with ink text;
 * colours off = plain with a border-coloured bar. The live card is solid in the class colour (`.cal-chip.is-now`).
 */
export function chipStyle(theme: Theme, subject: string, status: DisplayStatus, live = false) {
  const tone = theme.tones[toneFor(subject, status)];
  if (!theme.look.colors) return { bg: "transparent", bar: theme.border, text: theme.fg, sub: theme.mutedFg, roomBg: theme.muted, solid: false };
  if (theme.look.bold || live) return { bg: tone.fill, bar: "transparent", text: tone.ink, sub: tone.ink, roomBg: tint(tone.ink, 0.12), solid: true };
  return { bg: tone.container, bar: tone.fill, text: tone.onContainer, sub: tone.onContainer, roomBg: tint(theme.bg, 0.5), solid: false };
}

export const fonts = {
  regular: "Satoshi-Regular",
  medium: "Satoshi-Medium",
  bold: "Satoshi-Bold",
};

/** Times, rooms and counts line up in columns. */
export const tabular: TextStyle = { fontVariant: ["tabular-nums"] };

/** Type scale (spec §1). Nothing interactive or informative below 13. */
export const type = {
  badge: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14 },
  meta: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  cardTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20 },
  title: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 24 },
  headline: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
} satisfies Record<string, TextStyle>;

/** 4-point spacing; the screen gutter is 16. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, gutter: 16 } as const;
export const radii = { pill: 999, control: 12, card: 12, sheet: 24, indicator: 16 } as const;
/** Smallest touch target in dp. */
export const TARGET = 48;

/** Motion (spec §1). Reduce motion turns durations to 0 and springs into fades. */
export const motion = {
  press: 120,
  fade: 180,
  scrim: 200,
  colour: 240,
  pressScale: 0.97,
  sheetSpring: { damping: 26, stiffness: 320, mass: 1 },
  navSpring: { damping: 22, stiffness: 400, mass: 1 },
} as const;
