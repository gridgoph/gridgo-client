/**
 * Express Preview on one screen (gridgo-client#480, report CEB14BA0; gridgo-api
 * `docs/EXPRESS_API.md`, "Per-page preview, orientation and Plans"). Pure
 * rules: the request each file sends, which prepared result belongs to the
 * current settings, every page's colour tier and counts, the Choose box, and
 * the Plans options. Prices are never worked out here: every peso on Preview
 * is a `POST /express/shops` total for the exact settings.
 */

import type { ExpressDraftFile, ExpressPreviewFile, ExpressPreviewPage } from "@/lib/api";
import type {
  ExpressColourMode,
  ExpressOrientation,
  ExpressPaper,
  ExpressPlanSize,
  ExpressPlanType,
  ExpressPrint,
  ExpressProduct,
} from "@/lib/express";

export type PageTier = "bw" | "light" | "full";

/**
 * Said where the pages would be when GRIDGO answers that it could not prepare
 * a file and gave nothing to print from instead. The step used to go on saying
 * "Checking colour on 10 pages…" for good; Try again beside it asks GRIDGO to
 * prepare the file afresh.
 */
export const PREVIEW_NOT_PREPARED =
  "GRIDGO could not prepare these pages. Try again, or save the file again as a PDF and add that.";

/** A file GRIDGO could not prepare and cannot print from the original either. */
export function previewNotPrepared(result: Pick<ExpressPreviewFile, "status" | "fallback"> | null | undefined): boolean {
  return result?.status === "failed" && !result.fallback;
}

export const COLOUR_MODE_OPTIONS: { value: ExpressColourMode; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "all_bw", label: "All B&W" },
  { value: "choose", label: "Choose" },
];

export const ORIENTATION_OPTIONS: { value: ExpressOrientation; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "portrait", label: "Portrait" },
  { value: "landscape", label: "Landscape" },
];

/** The Preview's own paper words: tighter than the older rows ("210×297 mm"). */
export const DOCUMENT_PAPERS: { value: ExpressPaper; label: string; detail: string }[] = [
  { value: "a4", label: "A4", detail: "210×297 mm" },
  { value: "short", label: "Short", detail: "8.5×11 in" },
  { value: "long", label: "Long", detail: "8.5×13 in" },
  { value: "a3", label: "A3", detail: "297×420 mm" },
];

export const PREVIEW_LAYOUTS: { value: ExpressPrint["layout"]; label: string }[] = [
  { value: "fit_to_paper", label: "Fit to page" },
  { value: "actual_size_centered", label: "Centred" },
  { value: "actual_size_original_position", label: "Top-left" },
];

export const PLAN_TYPES: { value: ExpressPlanType; label: string }[] = [
  { value: "whiteprint", label: "Whiteprint" },
  { value: "blue_ink", label: "Blue ink" },
  { value: "blue_paper", label: "Blue paper" },
];

export const PLAN_SIZES: { value: ExpressPlanSize; label: string }[] = [
  { value: "20x30", label: "20×30 in" },
  { value: "24x36", label: "24×36 in" },
  { value: "30x40", label: "30×40 in" },
  { value: "a2", label: "A2" },
  { value: "a1", label: "A1" },
  { value: "a0", label: "A0" },
];

export function planSizeLabel(size: ExpressPlanSize): string {
  return PLAN_SIZES.find((row) => row.value === size)?.label ?? size;
}

/** "24 × 36 in" for the file card, the viewer and its chips. */
export function planSizeWords(size: ExpressPlanSize): string {
  const inches = /^(\d+)x(\d+)$/.exec(size);
  return inches ? `${inches[1]} × ${inches[2]} in` : size.toUpperCase();
}

/**
 * The plan size the way the page lies: "30 × 20 in · landscape", so Preview
 * says what the Files step said (UX review C-11).
 */
export function planSheetWords(size: ExpressPlanSize, landscape: boolean): string {
  const inches = /^(\d+)x(\d+)$/.exec(size);
  if (!inches) return planSizeWords(size);
  const [short, long] = [Number(inches[1]), Number(inches[2])].sort((a, b) => a - b);
  return landscape ? `${long} × ${short} in · landscape` : `${short} × ${long} in · portrait`;
}

export function planTypeLabel(type: ExpressPlanType): string {
  return PLAN_TYPES.find((row) => row.value === type)?.label ?? type;
}

export function previewLayoutLabel(layout: ExpressPrint["layout"]): string {
  return PREVIEW_LAYOUTS.find((row) => row.value === layout)?.label ?? layout;
}

/** The ink a plan prints in: Whiteprint is the client's choice, the blue types are blue. */
export function planInk(print: Pick<ExpressPrint, "planType" | "planColour">): "bw" | "colour" | "blue" {
  return print.planType === "whiteprint" ? print.planColour : "blue";
}

/** Blue paper is the one plan with a coloured backdrop (gridgo-api `paperColour`). */
export function planPaperColour(print: Pick<ExpressPrint, "product" | "planType">): "white" | "blue" {
  return print.product === "plans" && print.planType === "blue_paper" ? "blue" : "white";
}

/**
 * One file exactly as `POST /express/preview`, `/express/shops` and
 * `/express/drafts` take it under the per-page contract. Plans are always one
 * side and Auto orientation; a blue plan always sends `colour: "blue"`.
 */
export function previewFile(print: ExpressPrint, previewKey: string | null = null): ExpressDraftFile {
  const common = {
    fileId: print.fileId,
    copies: print.copies,
    ...(print.pageRange ? { pageRange: print.pageRange } : {}),
    printVersion: 2 as const,
    layout: print.layout,
    ...(print.note.trim() ? { note: print.note.trim() } : {}),
    acceptedWarnings: print.acceptedWarnings,
    ...(previewKey ? { previewKey } : {}),
  };
  if (print.product === "plans") {
    return { ...common, paper: print.planSize, planType: print.planType, colour: planInk(print), orientation: print.orientation, sides: "one" };
  }
  return {
    ...common,
    paper: print.paper,
    colourMode: print.colourMode,
    ...(print.colourMode === "choose" ? { colourPages: normalColourPages(print.colourPages) } : {}),
    orientation: print.orientation,
    sides: print.sides,
  };
}

/** Every request in one Express order is one product. */
export function orderProduct(prints: Pick<ExpressPrint, "product">[]): ExpressProduct {
  return prints.some((print) => print.product === "plans") ? "plans" : "documents";
}

/**
 * What a prepared result is bound to: every choice gridgo-api puts in its
 * `analysisKey` (copies and the note are not). A result is shown and its key
 * sent only while this still matches.
 */
export function specKey(print: ExpressPrint): string {
  const file = previewFile({ ...print, copies: 1, note: "", acceptedWarnings: [] });
  return JSON.stringify([file.fileId, file.paper, file.colourMode ?? null, file.colourPages ?? null, file.orientation, file.layout, file.pageRange ?? null, file.sides, file.planType ?? null, file.colour ?? null]);
}

/**
 * What a page's measured colour is bound to: the page as it prints (paper,
 * orientation, layout, selection), not the colour choice. Choose can redraw its
 * counts from the last result with the same geometry while the next one runs.
 */
export function geometryKey(print: ExpressPrint): string {
  return JSON.stringify([print.fileId, print.product, print.product === "plans" ? print.planSize : print.paper, print.orientation, print.layout, print.pageRange ?? null, print.sides]);
}

/** Pages as written in the Choose box, in order, or null when the text is not a page list. */
export function parsePageList(text: string, total: number): number[] | null {
  if (!text.trim()) return [];
  if (text.length > 1000) return null;
  const pages = new Set<number>();
  for (const part of text.split(",")) {
    if (!part.trim()) continue;
    const match = /^\s*([1-9]\d*)\s*(?:-\s*([1-9]\d*)\s*)?$/.exec(part);
    if (!match) return null;
    const first = Number(match[1]);
    const last = Number(match[2] ?? match[1]);
    if (first > last || last > total) return null;
    for (let page = first; page <= last; page++) pages.add(page);
  }
  return [...pages].sort((a, b) => a - b);
}

/** "2-4, 8" from pages, shortest form, the way the box shows a tapped choice. */
export function pageListText(pages: number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let index = 0; index < sorted.length; index++) {
    const start = sorted[index];
    let end = start;
    while (sorted[index + 1] === end + 1) end = sorted[++index];
    parts.push(end - start >= 2 ? `${start}-${end}` : end === start ? `${start}` : `${start}, ${end}`);
  }
  return parts.join(", ");
}

/** The box's text with trailing commas and spaces dropped, as sent to GRIDGO. */
export function normalColourPages(text: string): string {
  return text.replace(/[\s,]+$/g, "").replace(/^[\s,]+/g, "").trim();
}

export function tierOf(page: Pick<ExpressPreviewPage, "measuredTier" | "strongColourBps">, lightMaxBps: number): PageTier {
  const measured = page.measuredTier;
  if (measured === "bw" || measured === "light" || measured === "full") return measured as PageTier;
  const bps = page.strongColourBps ?? 0;
  return bps <= 0 ? "bw" : bps <= lightMaxBps ? "light" : "full";
}

export type PageView = {
  page: number;
  measured: PageTier;
  /** What it prints as and is priced as. */
  tier: PageTier;
  /** Choose: the page is on the colour list. */
  chosen: boolean;
  /** The client moved it off its measured tier. */
  youSet: boolean;
};

/**
 * Every printed page's tier under the current colour mode — gridgo-api's own
 * rule (`priceExpressPages`): All B&W prints every page grey; Choose prints a
 * page off the list grey and one on it at its measured tier, so a page with no
 * strong colour stays B&W even when chosen.
 */
export function pageViews(
  pages: Pick<ExpressPreviewPage, "page" | "measuredTier" | "strongColourBps">[],
  print: Pick<ExpressPrint, "colourMode" | "colourPages">,
  lightMaxBps: number,
): PageView[] {
  const total = pages.reduce((max, page) => Math.max(max, page.page), 0);
  const chosen = new Set(print.colourMode === "choose" ? (parsePageList(print.colourPages, total) ?? []) : []);
  return pages.map((page) => {
    const measured = tierOf(page, lightMaxBps);
    const tier = print.colourMode === "all_bw" || (print.colourMode === "choose" && !chosen.has(page.page)) ? "bw" : measured;
    return { page: page.page, measured, tier, chosen: chosen.has(page.page), youSet: tier !== measured };
  });
}

export function tierCounts(views: Pick<PageView, "tier">[]): Record<PageTier, number> {
  return {
    bw: views.filter((view) => view.tier === "bw").length,
    light: views.filter((view) => view.tier === "light").length,
    full: views.filter((view) => view.tier === "full").length,
  };
}

/** "9 B&W · 2 light colour · 1 full colour", leaving out an empty tier. */
export function countsLine(counts: Record<PageTier, number>): string {
  const parts = [
    counts.bw ? `${counts.bw} B&W` : null,
    counts.light ? `${counts.light} light colour` : null,
    counts.full ? `${counts.full} full colour` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "No pages";
}

export function tierWord(tier: PageTier): string {
  return tier === "bw" ? "B&W" : tier === "light" ? "Light colour" : "Full colour";
}

/** The short tag under a page in the grid ("5 · Light"). */
export function tierTag(tier: PageTier): string {
  return tier === "bw" ? "B&W" : tier === "light" ? "Light" : "Full";
}

/** The colour list Choose opens with: the pages GRIDGO found colour on, so Choose starts where Auto is. */
export function measuredColourPages(views: Pick<PageView, "page" | "measured">[]): string {
  return pageListText(views.filter((view) => view.measured !== "bw").map((view) => view.page));
}

/** One page flipped between colour and B&W in Choose. */
export function togglePage(text: string, page: number, total: number, colour: boolean): string {
  const pages = parsePageList(text, total) ?? [];
  const next = colour ? [...pages, page] : pages.filter((row) => row !== page);
  return pageListText(next);
}

/** "Up to 25%" from GRIDGO's Light colour limit (`expressLightColourMaxBps`). */
export function lightLimitPercent(bps: number): string {
  const percent = bps / 100;
  return `${Number.isInteger(percent) ? percent : percent.toFixed(1)}%`;
}

/** The Light colour limit from settings: gridgo-api's default is 2500 (25%). */
export const LIGHT_MAX_BPS_DEFAULT = 2500;

/** Pages with a ready measurement for this print, else null while GRIDGO prepares it. */
export function readyPages(result: ExpressPreviewFile | null | undefined): ExpressPreviewPage[] | null {
  return result?.status === "ready" && Array.isArray(result.pages) ? result.pages : null;
}

/** Where one printed page's picture is read from: a resolver path and its retry. */
export type PageImageSource = { page: number; downloadUrlPath: string; retryPath: string | null };

/**
 * The picture of printed page `index` (0-based, in print order) of a prepared
 * file (gridgo-api#484): the page's own resolver from `POST /express/preview`.
 * An API that sends no per-page resolvers still serves page one of the
 * prepared PDF; every later page then has no picture (null), never page one's.
 * Null too while the print is still being prepared.
 */
export function pageImageSource(result: ExpressPreviewFile | null | undefined, index: number): PageImageSource | null {
  const pages = readyPages(result);
  if (!pages || !result) return null;
  const preview = pages[index]?.preview;
  if (preview?.downloadUrlPath) {
    return { page: preview.page ?? index + 1, downloadUrlPath: preview.downloadUrlPath, retryPath: preview.retryPath ?? null };
  }
  if (index === 0 && result.outputFileId && !pages.some((row) => row.preview)) {
    const id = encodeURIComponent(result.outputFileId);
    return { page: 1, downloadUrlPath: `/files/${id}/preview-url`, retryPath: `/files/${id}/preview` };
  }
  return null;
}

/** Whether the page prints landscape: forced by the choice, else the file's own page. */
export function printsLandscape(
  orientation: ExpressOrientation,
  fileSize: { widthMilli: number; heightMilli: number } | null,
): boolean {
  if (orientation === "landscape") return true;
  if (orientation === "portrait") return false;
  return fileSize != null && fileSize.widthMilli > fileSize.heightMilli;
}

/**
 * The colour help line under COLOUR on the settings view. One page names its
 * own tier; a longer file gives the counts.
 */
export function colourHelp(print: ExpressPrint, views: PageView[] | null): string {
  if (print.colourMode === "all_bw") return "Every page uses the B&W rate.";
  if (print.colourMode === "choose") {
    return views ? countsLine(tierCounts(views)) : "Only selected pages print in colour.";
  }
  if (!views) return "Checking colour and price per page…";
  if (views.length === 1) return `${tierWord(views[0].tier)} rate · based on your file`;
  return `${countsLine(tierCounts(views))}. Priced per page.`;
}

/** Original page numbers, identical to the print and colour ranges on the draft. */
export function reviewInk(print: ExpressPrint, perPage: boolean): string {
  if (!perPage) return print.colour === "bw" ? "B&W" : "Colour";
  if (print.product === "plans") return planTypeLabel(print.planType);
  return documentInk(print.colourMode, print.colourPages);
}

/** The same page numbers are shown on the saved job and in the preview. */
export function documentInk(mode: ExpressColourMode, colourPages: string): string {
  if (mode === "all_bw") return "B&W";
  if (mode === "auto") return "Auto colour";
  const pages = normalColourPages(colourPages);
  if (!pages) return "B&W";
  return `Colour on ${/^\d+$/.test(pages) ? "page" : "pages"} ${pages}`;
}

/** The line under the Plans colour and sides. */
export function planHelp(print: Pick<ExpressPrint, "planType">): string {
  return print.planType === "whiteprint"
    ? "Plans always print on one side. Colour is checked against your file."
    : "Plans always print on one side. Every colour in your file prints as blue.";
}
