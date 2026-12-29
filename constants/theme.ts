/**
 * GRIDGO design tokens.
 *
 * This is the JavaScript mirror of `global.css`. Styling belongs in NativeWind
 * classes — reach for these values only where a class cannot go: the React
 * Navigation theme, the status bar, the system UI background, map styles, and
 * anything on the AGENTS.md style exception list.
 *
 * The two files must stay in step. Change a value here and change it there.
 */

import { fontFamily } from "@/constants/fonts";

export type ThemeName = "light" | "dark";

export const colors = {
  light: {
    /** Screen background */
    canvas: "#F8F8F8",
    /** Cards, sheets, navigation */
    surface: "#FFFFFF",
    /** Inactive panels, grouping */
    surfaceVariant: "#F0F0F0",
    /** Selected/elevated panel */
    surfaceHigh: "#FFFFFF",

    /** Headings and core data */
    textPrimary: "#1A1A1A",
    /** Supporting text */
    textSecondary: "#4A4A4A",
    /** Metadata, inactive labels */
    textMuted: "#686868",

    /** Cards, fields, dividers */
    outline: "#DCDCDC",
    /** Quiet divider */
    outlineSubtle: "#EEEEEE",

    /** Monochrome structural control */
    accent: "#1A1A1A",
    /** Text/icon on accent */
    accentOn: "#FFFFFF",

    /** Small links and badges, "View all" */
    brand: "#D4A017",
    previewGo: "#f7bf00",
    /** GRIDGO logo dot only */
    brandLogo: "#FFDE58",

    /** Primary CTA, current step, active nav, map route */
    actionYellow: "#FFDE58",
    /** Text/icon on actionYellow */
    actionYellowOn: "#1A1A1A",
    /** Recessive ink on the yellow field - the mark's "GO" and the launch line. */
    actionYellowOnMuted: "#5B5B5B",
    /** A quiet yellow field: the Express "Discussing price" bar. Never a button. */
    actionYellowSoft: "#FFF6D1",
    /** The price card's paler field and its divider (14BC3220, P1-R4). */
    actionYellowWash: "#FFFBEA",
    actionYellowRule: "#EADFA8",

    /** Approved, completed */
    success: "#2E7D32",
    /** Blocked, failed */
    error: "#C62828",
    /** Risk, attention */
    warning: "#974900",
    /** Informational, support */
    info: "#1565C0",

    overlayHover: "rgba(0, 0, 0, 0.04)",
    overlayPressed: "rgba(0, 0, 0, 0.08)",
    scrim: "rgba(0, 0, 0, 0.4)",
    /** The tour's dim around the lit control. */
    tourScrim: "rgba(0, 0, 0, 0.55)",
    /** The edge of the tour's cut-out. */
    tourRing: "#FFFFFF",

    /** Express map: a shop's storefront glyph. */
    printerShop: "#1E7F4F",
    /** Express map: a home printer's house glyph and barangay circle. */
    printerHome: "#E07B00",
    printerHomeInk: "#B35F00",
    printerHomeTint: "#FFF1E0",
    /** The small blue tick on a verified printer. */
    verifiedTick: "#2F6FED",
    /** The white glyph on a printer's coloured mark, in both themes. */
    printerMarkInk: "#FFFFFF",
    /** The Deliver-minimum panel's tint and ink. */
    noticeTint: "#FFF4DC",
    noticeInk: "#8A5A00",
    /** Shop ratings: a shop's initials and the small stars in its summary. */
    ratingInk: "#7A5C00",
    /** The order calendar: a day a shop can make, and a rush day. The same in both themes. */
    dayOpen: "#FFFFFF",
    dayRush: "#D93A3D",
  },
  dark: {
    canvas: "#000000",
    surface: "#141414",
    surfaceVariant: "#1E1E1E",
    surfaceHigh: "#2A2A2A",

    textPrimary: "#F0F0F0",
    textSecondary: "#CCCCCC",
    textMuted: "#9B9B9B",

    outline: "#2E2E2E",
    outlineSubtle: "#1E1E1E",

    accent: "#F0F0F0",
    accentOn: "#000000",

    brand: "#FFDE58",
    previewGo: "#ffde58",
    brandLogo: "#FFDE58",

    actionYellow: "#FFDE58",
    actionYellowOn: "#1A1A1A",
    /** Recessive ink on the yellow field - the mark's "GO" and the launch line. */
    actionYellowOnMuted: "#5B5B5B",
    actionYellowSoft: "#2B2610",
    actionYellowWash: "#1F1C0E",
    actionYellowRule: "#4A4220",

    success: "#66BB6A",
    error: "#EF5350",
    warning: "#FFCA28",
    info: "#42A5F5",

    overlayHover: "rgba(255, 255, 255, 0.04)",
    overlayPressed: "rgba(255, 255, 255, 0.08)",
    scrim: "rgba(0, 0, 0, 0.6)",
    tourScrim: "rgba(0, 0, 0, 0.72)",
    tourRing: "#F0F0F0",

    printerShop: "#1E7F4F",
    printerHome: "#E07B00",
    printerHomeInk: "#F0A040",
    printerHomeTint: "#3A2A12",
    verifiedTick: "#2F6FED",
    printerMarkInk: "#FFFFFF",
    noticeTint: "#3A2E10",
    noticeInk: "#F0B03C",
    ratingInk: "#FFDE58",
    dayOpen: "#FFFFFF",
    dayRush: "#D93A3D",
  },
} as const;

export type ColorToken = keyof typeof colors.light;

/**
 * Xeno's Printshop Builder (gridgo-client#571): the 8-bit panels of the
 * Founding User screen. Dark is the report's own palette, value for value;
 * Light keeps the same chunky outlines and bevels on the light surfaces. The
 * yellow and red are the game's and do not switch.
 */
export const questColors = {
  light: {
    page: "#F8F8F8",
    panel: "#FFFFFF",
    panelHigh: "#F0F0F0",
    line: "#1A1A1A",
    bevel: "#DCDCDC",
    footerLine: "#1A1A1A",
    tile: "#F0F0F0",
    tileLine: "#1A1A1A",
    tileBevel: "#DCDCDC",
    tileNext: "#FFFFFF",
    tileNextLine: "#7A7A7A",
    title: "#1A1A1A",
    body: "#4A4A4A",
    label: "#7A7A7A",
    locked: "#9E9E9E",
    pillFill: "#1A1A1A",
    pillInk: "#FFFFFF",
    starOff: "#DCDCDC",
    yellowInk: "#8A6D00",
    tileNextInk: "#8A6D00",
    scrim: "rgba(0, 0, 0, 0.55)",
  },
  dark: {
    page: "#000000",
    panel: "#1B1B1B",
    panelHigh: "#2A2A2A",
    line: "#111111",
    bevel: "#000000",
    footerLine: "#2E2E2E",
    tile: "#161616",
    tileLine: "#111111",
    tileBevel: "#0F0F0F",
    tileNext: "#0E0E0E",
    tileNextLine: "#595959",
    title: "#FFFFFF",
    body: "#B8B8B8",
    label: "#9A9A9A",
    locked: "#6E6E6E",
    pillFill: "#F2F2F2",
    pillInk: "#111111",
    starOff: "#3A3A3A",
    yellowInk: "#FFDE59",
    /** The next tile's dim olive-yellow, as the report draws it. */
    tileNextInk: "#594E1F",
    scrim: "rgba(0, 0, 0, 0.8)",
  },
  yellow: "#FFDE59",
  yellowBevel: "#C9A400",
  yellowDrop: "#5A4300",
  yellowOn: "#111111",
  red: "#E5484D",
  redBevel: "#9E2A2E",
  white: "#FFFFFF",
  ink: "#111111",
  /** The street's own sky behind the art, the HUD counter and the confetti. */
  sky: "#78C6F2",
  hudDark: "#1B1B1B",
  hudDarkBevel: "#000000",
  tapRed: "#E53935",
  confettiPurple: "#8B5CF6",
  confettiGreen: "#4CAF50",
} as const;

/**
 * Paper and ink that do not switch with the theme: the handover claim slip,
 * and the signature pad and its previews. A QR scans as dark modules on light
 * paper, a code shown to a rider in daylight wants the most contrast there
 * is, and a signature is kept as black ink on white, so the pad shows exactly
 * that. Mirrors the `slip-*` colours in `global.css`.
 */
export const claimSlip = {
  paper: "#FFFFFF",
  ink: "#000000",
  inkMuted: "#4A4A4A",
  rule: "#DCDCDC",
} as const;

/**
 * Words set on a photo (Home's Featured Prints tiles). A photo does not switch
 * with the theme, so neither does the ink on it or the shade under that ink:
 * white over a dark fade reads on a pale blueprint and a dark shirt alike.
 */
export const photoLabel = {
  ink: "#FFFFFF",
  inkMuted: "rgba(255, 255, 255, 0.82)",
  /** How dark the shade is behind the words. */
  shadeAlpha: 0.62,
} as const;

/** The shade at `alpha` (0–1), for the fade above a photo label. */
export function photoShade(alpha: number): string {
  return `rgba(0, 0, 0, ${Math.round(alpha * 1000) / 1000})`;
}

/**
 * The share story image (gridgo-client#341): GRIDGO black and yellow whatever
 * the theme, because it leaves the app as a picture. The QR sits as black
 * modules on a yellow plate, which scans; never yellow on black.
 */
export const storyCard = {
  ground: colors.dark.canvas,
  ink: colors.dark.textPrimary,
  inkSoft: colors.dark.textSecondary,
  inkMuted: colors.dark.textMuted,
  quiet: colors.dark.surfaceHigh,
  rule: colors.dark.outline,
  yellow: colors.dark.actionYellow,
  onYellow: colors.dark.canvas,
} as const;

/**
 * Type scale. Each step names the Satoshi cut it is set in — React Native
 * resolves a font by family, not by weight. Mirrors the `text-*` utilities.
 */
export const typography = {
  display: { fontSize: 32, lineHeight: 38, fontFamily: fontFamily.bold },
  h1: { fontSize: 28, lineHeight: 34, fontFamily: fontFamily.bold },
  h2: { fontSize: 24, lineHeight: 30, fontFamily: fontFamily.bold },
  h3: { fontSize: 20, lineHeight: 26, fontFamily: fontFamily.bold },
  bodyLarge: { fontSize: 16, lineHeight: 24, fontFamily: fontFamily.regular },
  body: { fontSize: 14, lineHeight: 20, fontFamily: fontFamily.regular },
  caption: { fontSize: 12, lineHeight: 16, fontFamily: fontFamily.regular },
  /** Tab bar labels only — see the note on `text-nav` in global.css. */
  nav: { fontSize: 10, lineHeight: 16, fontFamily: fontFamily.regular },
  button: { fontSize: 14, lineHeight: 20, fontFamily: fontFamily.bold },
  overline: {
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 1.5,
    fontFamily: fontFamily.medium,
  },
} as const;

/** 4px base. Standard gaps are 8, 12, 16, 24, 32. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** 16px page padding on mobile. */
export const pagePadding = 16;

/** Fields 12, cards 12–16, pills 999. Do not mix arbitrary values. */
export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  field: 12,
  card: 16,
  pill: 9999,
} as const;

/** Minimum size of every tappable control, in dp. */
export const touchTarget = 44;

/** Emphasis levels for non-default control states. */
export const emphasis = {
  disabled: 0.38,
  hoverOverlay: 0.04,
  pressedOverlay: 0.08,
} as const;

/** 160–240ms ease-out. Respect reduced motion. */
export const motion = {
  fast: 160,
  base: 200,
  slow: 240,
} as const;

/** Border first. Use these only when a border cannot carry the separation. */
export const elevation = {
  card: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  sheet: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 8,
  },
} as const;

/**
 * The full-screen file viewer (gridgo-client#480): dark in both themes, so a
 * page reads the way it prints, against black. Blue paper is drawn with the
 * plan's own paper colour behind it (gridgo-api `paperColour: "blue"`).
 */
export const fileViewer = {
  canvas: "#000000",
  paper: "#FFFFFF",
  /** Words drawn on the page itself while it loads or fails. */
  paperInk: "#1A1A1A",
  paperInkMuted: "#5A5A5A",
  control: "#1E1E1E",
  ink: "#F0F0F0",
  inkMuted: "#9A9A9A",
  /** The enlarged plan sample's backdrop: the page stays faintly in view. */
  scrim: "rgba(0, 0, 0, 0.9)",
  bluePaper: "#7FB2E5",
  blueInk: "#1D4FA3",
} as const;

/**
 * The "Proof" job ticket (approved 19 Dec 2026): one plate-black ticket per
 * screen on a light page (white paper ticket in Dark) framed by print crop
 * marks and a dotted tear line. Every foreground pair meets WCAG AA
 * (>= 4.5:1 for text, >= 3:1 for controls, tear dots and crop marks) in both
 * themes — asserted in `components/__tests__/ProofTicket.test.tsx`.
 */
export const proofTicket = {
  light: {
    surface: "#141414",
    ink: "#FFFFFF",
    inkMuted: "#B8B8B8",
    controlFill: "#242424",
    controlBorder: "#737373",
    tearDot: "#737373",
    cropMark: "#6B6B6B",
    spot: "#FFDE58",
    success: "#81C784",
    error: "#FF8A80",
    warning: "#FFD54F",
  },
  dark: {
    surface: "#FFFFFF",
    ink: "#141414",
    inkMuted: "#575757",
    controlFill: "#F0F0F0",
    controlBorder: "#737373",
    tearDot: "#737373",
    cropMark: "#8C8C8C",
    spot: "#141414",
    success: "#1B5E20",
    error: "#B71C1C",
    warning: "#945600",
  },
} as const;
