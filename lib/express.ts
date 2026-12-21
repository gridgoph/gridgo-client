/**
 * Express document printing (gridgo-client#442/#443; gridgo-api
 * `docs/EXPRESS_API.md`). Pure rules only: what a print setting defaults to,
 * which warnings a file raises, when the "Looks right" tick still holds, and
 * how the shop sheet orders shops. Screens and the store compose these.
 */

import type { ArtworkLink, DetectedArtwork, ExpressFareLimit, ExpressOrder, ExpressShop, StoredFile } from "@/lib/api";
import { EXPRESS_LIMIT_BYTES, EXPRESS_MAX_PAGES, isOverLimit, tooLargeLine } from "@/lib/upload/limits";

/** A3 is priced by each shop and paid after the shop accepts (B26328C8). */
export type ExpressPaper = "a4" | "short" | "long" | "a3";
export type ExpressColour = "bw" | "colour";
export type ExpressSides = "one" | "two";
export type ExpressLayout = "fit_to_paper" | "actual_size_centered" | "actual_size_original_position";
export type ExpressWarningCode = "paper_size_mismatch" | "rgb_colour";
export type ExpressShopSort = "nearest" | "top_rated" | "fewest_jobs";
export type ExpressFulfilment = "pickup" | "delivery";

/** One file's print settings, exactly the fields `POST /express/drafts` takes per file. */
export type ExpressPrint = {
  fileId: string;
  copies: number;
  /** Null prints every page. */
  pageRange: string | null;
  paper: ExpressPaper;
  colour: ExpressColour;
  sides: ExpressSides;
  layout: ExpressLayout;
  note: string;
  acceptedWarnings: ExpressWarningCode[];
  /**
   * The per-page contract (CEB14BA0, gridgo-api `docs/EXPRESS_API.md`
   * "Per-page preview, orientation and Plans"). `colour` above is the
   * released whole-file switch; these are read only where the API answers
   * `POST /express/preview` (`printVersion` 2 in the store).
   */
  product: ExpressProduct;
  colourMode: ExpressColourMode;
  /** Choose only: the colour pages as typed, e.g. "8, 12". */
  colourPages: string;
  orientation: ExpressOrientation;
  planType: ExpressPlanType;
  planSize: ExpressPlanSize;
  /** Whiteprint only; Blue ink and Blue paper always print blue. */
  planColour: ExpressColour;
  /** The file was plan-sized, so Preview opened it as Plans (Undo goes back). */
  switchedToPlans: boolean;
  /**
   * For an A3 (or mixed-A3) file on Express Documents (gridgo-client#601):
   * null until the client picks "Print on A3" or "Shrink to fit A4" (or picks
   * a paper in the paper picker). Neither is preselected until then.
   */
  a3Choice?: ExpressPaper | null;
};

export type ExpressProduct = "documents" | "plans";
export type ExpressColourMode = "auto" | "all_bw" | "choose";
export type ExpressOrientation = "auto" | "portrait" | "landscape";
export type ExpressPlanType = "whiteprint" | "blue_ink" | "blue_paper";
export type ExpressPlanSize = "20x30" | "24x36" | "30x40" | "a2" | "a1" | "a0";

export const EXPRESS_DOCUMENT_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/png",
  "image/jpeg",
];

/**
 * Said on the row of a file Express cannot print: what happened, what it
 * takes and how big, beside the row's "Choose another file". Never a storage
 * code, and never "Try again": the same file would get the same answer.
 */
export const EXPRESS_TYPE_REFUSAL =
  "Express cannot print this kind of file. Choose a PDF, Word, PNG or JPG file, up to 64 MB (Word up to 16 MB).";

const HEIC_REFUSAL =
  "iPhone HEIC photos cannot be printed from. In Settings › Camera, choose Most Compatible, or export the image as JPEG first.";

/** Types GRIDGO stores as artwork today; WebP is left to GRIDGO, as before. */
const SENDABLE_TYPES = new Set([...EXPRESS_DOCUMENT_TYPES, "image/jpg", "image/webp"]);
const SENDABLE_EXTENSIONS = new Set(["pdf", "docx", "png", "jpg", "jpeg", "webp"]);

/**
 * Why a picked file is not sent to Express, or null to send it.
 *
 * Some pickers ignore the type filter (a file manager, a share from another
 * app), and the file used to upload whole before GRIDGO refused it, with a
 * Try again that could never work. Only a file that is plainly another kind
 * is turned away here: a picker that names no type, or a generic one, is
 * still sent and GRIDGO reads the bytes.
 */
export function expressTypeProblem(name: string, mimeType?: string | null): string | null {
  const type = (mimeType ?? "").toLowerCase().split(";")[0].trim();
  const extension = /\.([a-z0-9]+)$/i.exec(name.trim())?.[1]?.toLowerCase() ?? null;
  if (type === "image/heic" || type === "image/heif" || extension === "heic" || extension === "heif") return HEIC_REFUSAL;
  if (SENDABLE_TYPES.has(type)) return null;
  if (extension) return SENDABLE_EXTENSIONS.has(extension) ? null : EXPRESS_TYPE_REFUSAL;
  return type && type !== "application/octet-stream" ? EXPRESS_TYPE_REFUSAL : null;
}

/** Plan sizes in millimetres, portrait. */
export const PLAN_MM: Record<ExpressPlanSize, { width: number; height: number }> = {
  "20x30": { width: 508, height: 762 },
  "24x36": { width: 609.6, height: 914.4 },
  "30x40": { width: 762, height: 1016 },
  a2: { width: 420, height: 594 },
  a1: { width: 594, height: 841 },
  a0: { width: 841, height: 1189 },
};

/**
 * The plan size a file's own page is, within 3 mm either way, or null. A file
 * this big is a drawing, so Preview opens it as Plans and says so.
 */
export function filePlanSize(detected: DetectedArtwork | null | undefined): ExpressPlanSize | null {
  const width = detected?.widthMilli;
  const height = detected?.heightMilli;
  if (!width || !height || width <= 0 || height <= 0) return null;
  const short = Math.min(width, height) / 1000;
  const long = Math.max(width, height) / 1000;
  const match = (Object.keys(PLAN_MM) as ExpressPlanSize[]).find(
    (size) => Math.abs(PLAN_MM[size].width - short) <= 3 && Math.abs(PLAN_MM[size].height - long) <= 3,
  );
  return match ?? null;
}

export type { ExpressShop };

export const EXPRESS_MAX_FILES = 20;

export const EXPRESS_MAX_COPIES = 999;
export const EXPRESS_NOTE_MAX = 300;

export const PAPER_OPTIONS: { value: ExpressPaper; label: string; detail: string }[] = [
  { value: "a4", label: "A4", detail: "210 × 297 mm" },
  { value: "short", label: "Short", detail: "8.5 × 11 in" },
  { value: "long", label: "Long", detail: "8.5 × 13 in" },
  { value: "a3", label: "A3", detail: "297 × 420 mm" },
];

export const LAYOUT_OPTIONS: { value: ExpressLayout; label: string }[] = [
  { value: "fit_to_paper", label: "Fit to page" },
  { value: "actual_size_centered", label: "Actual size, centred" },
  { value: "actual_size_original_position", label: "Actual size, top-left" },
];

export const SORT_OPTIONS: { value: ExpressShopSort; label: string }[] = [
  { value: "nearest", label: "Nearest" },
  { value: "top_rated", label: "Top rated" },
  { value: "fewest_jobs", label: "Fewest jobs" },
];

export function paperLabel(paper: ExpressPaper): string {
  return PAPER_OPTIONS.find((option) => option.value === paper)?.label ?? paper;
}

/**
 * The Orders card's spec line for an Express job, in the client's words:
 * "5 pages · A4 · 1 copy" (UX review C-09), never "Qty 1 · a4". Null when the
 * order carries no print settings to read.
 */
export function expressSpecLine(express: Pick<ExpressOrder, "printSettings" | "money"> | null | undefined): string | null {
  const settings = express?.printSettings ?? [];
  if (!settings.length) return null;
  const pages = express?.money?.printedPages ?? null;
  const parts: string[] = [];
  if (pages) parts.push(`${pages} ${pages === 1 ? "page" : "pages"}`);
  if (settings.length === 1) {
    const [print] = settings;
    parts.push(paperLabel(print.paper as ExpressPaper));
    parts.push(`${print.copies} ${print.copies === 1 ? "copy" : "copies"}`);
  } else {
    parts.push(`${settings.length} files`);
  }
  return parts.join(" · ");
}

export function layoutLabel(layout: ExpressLayout): string {
  return LAYOUT_OPTIONS.find((option) => option.value === layout)?.label ?? layout;
}

/** Width over height of the sheet, portrait. Long is 8.5 × 13 in. */
export function paperAspect(paper: ExpressPaper): number {
  if (paper === "short") return 8.5 / 11;
  if (paper === "long") return 8.5 / 13;
  return 210 / 297;
}

/**
 * Whether measured millimetres match A3 (297 × 420 mm, either orientation)
 * within 3 mm — the same tolerance `filePlanSize` uses.
 */
function isA3Dimensions(widthMilli: number | null | undefined, heightMilli: number | null | undefined): boolean {
  if (!widthMilli || !heightMilli || widthMilli <= 0 || heightMilli <= 0) return false;
  const short = Math.min(widthMilli, heightMilli) / 1000;
  const long = Math.max(widthMilli, heightMilli) / 1000;
  return Math.abs(short - PAPER_MM.a3.width) <= 3 && Math.abs(long - PAPER_MM.a3.height) <= 3;
}

/**
 * Whether an uploaded document carries A3 pages (gridgo-client#601):
 * - `"all"` when the file's own size is A3 and its pages are not mixed;
 * - `"mixed"` when pages differ in size and include A3 (page 1 A3 with other
 *   pages, or page 1 smaller with later A3 pages in `pageEnvelope`);
 * - `null` for A4 / Letter / Long / Legal / plan-sized or unknown files.
 */
export function fileA3Kind(detected: DetectedArtwork | null | undefined): "all" | "mixed" | null {
  if (!detected || filePlanSize(detected) != null) return null;
  const ownA3 = detected.pageSize?.toLowerCase() === "a3" || isA3Dimensions(detected.widthMilli, detected.heightMilli);
  const env = detected.pageEnvelope;
  const envA3 = env ? isA3Dimensions(env.shortSideMilli, env.longSideMilli) : false;
  if (!ownA3 && !envA3) return null;
  return env?.mixed ? "mixed" : "all";
}

/**
 * True when an Express Documents file has A3 pages and the client has not
 * chosen "Print on A3" or "Shrink to fit A4" (or another paper) yet.
 * Plans and flows where A3 is not offered (group orders, older APIs) are
 * never asked.
 */
export function needsA3Choice(file: StoredFile, print: ExpressPrint, offersA3 = true): boolean {
  if (!offersA3 || print.product !== "documents") return false;
  return fileA3Kind(file.detected) != null && print.a3Choice == null;
}

/**
 * The Express paper a file's own page size names, when it names one.
 * gridgo-api reads Letter (8.5 × 11 in) as short and Legal (8.5 × 14 in) has no
 * Express paper; Long is 8.5 × 13 in, which no standard name covers, so it is
 * matched by its measured size.
 */
export function filePaper(detected: DetectedArtwork | null | undefined): ExpressPaper | null {
  if (!detected) return null;
  const name = detected.pageSize?.toLowerCase() ?? null;
  // A3 is never a default: it changes who prices the job and when it is paid.
  if (name === "a4") return "a4";
  if (name === "letter") return "short";
  const width = detected.widthMilli;
  const height = detected.heightMilli;
  if (width != null && height != null && width > 0 && height > 0) {
    const short = Math.min(width, height) / 1000;
    const long = Math.max(width, height) / 1000;
    if (Math.abs(short - 215.9) <= 2 && Math.abs(long - 330.2) <= 2) return "long";
  }
  return null;
}

/** A file's page size as words, for the file card ("A4", "Letter", "216 × 330 mm"). */
export function filePaperName(detected: DetectedArtwork | null | undefined): string | null {
  if (!detected) return null;
  const paper = filePaper(detected);
  if (paper) return paperLabel(paper);
  if (detected.pageSize) return detected.pageSize;
  if (detected.widthMilli && detected.heightMilli) {
    return planPageWords(detected) ?? `${Math.round(detected.widthMilli / 1000)} × ${Math.round(detected.heightMilli / 1000)} mm`;
  }
  return null;
}

/**
 * A plan-sized page in inches, as the file reads: "30 × 20 in · landscape"
 * (UX review C-11). Plans are cut in whole inches, so the file card and the
 * Preview say the same size in the same unit. Null for anything smaller than
 * a plan or not a whole number of inches.
 */
export function planPageWords(size: { widthMilli?: number | null; heightMilli?: number | null }): string | null {
  if (!size.widthMilli || !size.heightMilli) return null;
  const width = size.widthMilli / 25_400;
  const height = size.heightMilli / 25_400;
  const whole = (inches: number) => Math.abs(inches - Math.round(inches)) <= 0.05;
  if (Math.max(width, height) <= 17 || !whole(width) || !whole(height)) return null;
  const shape = width > height ? "landscape" : width < height ? "portrait" : null;
  return [`${Math.round(width)} × ${Math.round(height)} in`, shape].filter(Boolean).join(" · ");
}

/** Pages GRIDGO counted in the file; images are one page. Null means unreadable. */
export function filePageCount(file: Pick<StoredFile, "detected" | "detectedContentType">): number | null {
  if (["image/png", "image/jpeg", "image/webp"].includes(file.detectedContentType)) return 1;
  const count = file.detected?.pageCount;
  return typeof count === "number" && Number.isSafeInteger(count) && count > 0 ? count : null;
}

/**
 * Over Express's own bounds — GRIDGO prepares every page itself, from at most
 * 64 MB and 200 PDF pages (`lib/upload/limits.ts`). Checked for a file from
 * My files too, which can hold artwork larger than Express allows.
 */
export function expressLimitProblem(file: Pick<StoredFile, "size" | "detected" | "detectedContentType">): string | null {
  if (isOverLimit(file.size, EXPRESS_LIMIT_BYTES)) {
    return `${tooLargeLine(file.size, EXPRESS_LIMIT_BYTES).replace("this upload", "Express")} Save a smaller copy, or split it into parts.`;
  }
  const pages = filePageCount(file);
  if (pages != null && pages > EXPRESS_MAX_PAGES) {
    return `This file has ${pages} pages. Express takes up to ${EXPRESS_MAX_PAGES} pages per file. Split it into smaller files.`;
  }
  return null;
}

/** A file Express can take: uploaded, ready, within its bounds, and with a page count the server read. */
export function expressFileProblem(file: StoredFile): string | null {
  if (file.state !== "ready") return "Still uploading";
  if (file.artworkCheck?.status === "failed") return "GRIDGO could not read this file. Save it again as a PDF, then add the new file.";
  const bounds = expressLimitProblem(file);
  if (bounds) return bounds;
  if (filePageCount(file) == null) return "Pages could not be counted. Save it as a PDF and upload again.";
  return null;
}

export function defaultPrint(file: StoredFile): ExpressPrint {
  const planSize = filePlanSize(file.detected);
  return {
    fileId: file.fileId,
    copies: 1,
    pageRange: null,
    paper: filePaper(file.detected) ?? "a4",
    colour: "bw",
    sides: "one",
    layout: "fit_to_paper",
    note: "",
    acceptedWarnings: [],
    product: "documents",
    colourMode: "auto",
    colourPages: "",
    orientation: "auto",
    planType: "whiteprint",
    planSize: planSize ?? "24x36",
    planColour: "bw",
    switchedToPlans: false,
    a3Choice: null,
  };
}

/**
 * A file added after a Whiteprint or Digital Blueprint card opened Express
 * (gridgo-client#505): Plans of that type, the size still read from the file.
 * The client chose Plans, so there is no "we switched" note to undo.
 */
export function planPrint(file: StoredFile, planType: ExpressPlanType): ExpressPrint {
  return { ...defaultPrint(file), product: "plans", planType };
}

/** The opening print on the per-page Preview: a plan-sized file opens as Plans. */
export function defaultPrintV2(file: StoredFile): ExpressPrint {
  const print = defaultPrint(file);
  return filePlanSize(file.detected) ? { ...print, product: "plans", switchedToPlans: true } : print;
}

export type ExpressWarning = {
  code: ExpressWarningCode;
  /** One short line. */
  message: string;
  /** The change that clears it, if there is one. */
  fix: { label: string; change: Partial<ExpressPrint> } | null;
};

/**
 * What GRIDGO tells the client before printing this file this way. A paper
 * mismatch offers the file's own paper when Express has it; an RGB file in
 * colour offers B&W. Accepting a warning keeps it in `acceptedWarnings`,
 * which the draft stores with the order.
 */
export function expressWarnings(file: StoredFile, print: ExpressPrint): ExpressWarning[] {
  const warnings: ExpressWarning[] = [];
  const own = filePaper(file.detected);
  const ownName = filePaperName(file.detected);
  const hasA3 = fileA3Kind(file.detected) != null;
  if (print.product === "plans") {
    const plan = planMismatch(file, print);
    if (plan) warnings.push(plan);
  } else if (hasA3 && print.paper === "a3") {
    // Printing an A3 or mixed-A3 file on A3 matches its A3 pages.
  } else if (ownName && own !== print.paper) {
    warnings.push({
      code: "paper_size_mismatch",
      message: `File is ${ownName}, printing on ${paperLabel(print.paper)}`,
      fix: own ? { label: `Use ${paperLabel(own)}`, change: { paper: own } } : null,
    });
  }
  const mode = file.detected?.colorMode;
  if (print.colour === "colour" && (mode === "rgb" || mode === "mixed")) {
    warnings.push({
      code: "rgb_colour",
      message: "Screen colours (RGB) may print a little duller",
      fix: { label: "Use B&W", change: { colour: "bw" } },
    });
  }
  return warnings;
}

/** "30×40 in", "A1": the plan size as the Size picker names it. */
export function planLabel(size: ExpressPlanSize): string {
  const inches = /^(\d+)x(\d+)$/.exec(size);
  return inches ? `${inches[1]}×${inches[2]} in` : size.toUpperCase();
}

/**
 * A file's own size on the Plans card (gridgo-client#516): an ISO plan size by
 * its name ("A1"), anything else as the Documents card says it ("A5",
 * "30 × 40 in · portrait"). gridgo-api names pages only up to A3, so A2–A0
 * are read from the measured size here.
 */
export function filePlanName(detected: DetectedArtwork | null | undefined): string | null {
  const plan = filePlanSize(detected);
  return plan && !/^\d/.test(plan) ? planLabel(plan) : filePaperName(detected);
}

/** Both Preview layouts show the chosen paper, even when page one of a mixed file differs. */
export function previewFileSummary(file: StoredFile, print: ExpressPrint, offersA3: boolean): string {
  const pages = filePageCount(file);
  const count = pages ? `${pages} ${pages === 1 ? "page" : "pages"}` : null;
  let size: string | null;
  if (print.product === "plans") {
    size = filePlanName(file.detected);
  } else if (offersA3 && fileA3Kind(file.detected)) {
    size = print.a3Choice == null ? null : `Prints on ${paperLabel(print.paper)}`;
  } else {
    size = filePaperName(file.detected);
  }
  return [count, size].filter(Boolean).join(" · ");
}

/**
 * Plans' paper warning, the Documents one in the plan's words (gridgo-client#516):
 * "File is A5, printing on 30×40 in". A file that is itself a plan size is
 * offered that size; rotation and fit to the plan stay as they are.
 */
function planMismatch(file: StoredFile, print: ExpressPrint): ExpressWarning | null {
  const own = filePlanSize(file.detected);
  if (own === print.planSize) return null;
  const ownName = own ? planLabel(own) : filePaperName(file.detected);
  if (!ownName) return null;
  return {
    code: "paper_size_mismatch",
    message: `File is ${ownName}, printing on ${planLabel(print.planSize)}`,
    fix: own ? { label: `Use ${planLabel(own)}`, change: { planSize: own } } : null,
  };
}

/** Warnings the client has not accepted yet. */
export function openWarnings(file: StoredFile, print: ExpressPrint): ExpressWarning[] {
  return expressWarnings(file, print).filter((warning) => !print.acceptedWarnings.includes(warning.code));
}

/**
 * Applies a settings change. Accepted warnings that no longer apply are
 * dropped, so the order only stores what the client actually saw. Picking a
 * paper on an A3 file settles the A3 question without silently accepting
 * mismatches on other flows (group orders, older APIs, or non-fit layouts).
 */
export function changePrint(file: StoredFile, print: ExpressPrint, change: Partial<ExpressPrint>): ExpressPrint {
  const hasA3 = fileA3Kind(file.detected) != null;
  const next: ExpressPrint = {
    ...print,
    ...change,
    ...(change.paper && hasA3 && change.a3Choice === undefined ? { a3Choice: change.paper } : {}),
  };
  const live = expressWarnings(file, next).map((warning) => warning.code);
  return { ...next, acceptedWarnings: next.acceptedWarnings.filter((code) => live.includes(code)) };
}

/**
 * Applies the client's answer to the A3 prompt: full-size A3 or shrink to fit
 * A4. Choosing Shrink to fit A4 accepts the paper-size mismatch so the old
 * "File is A3, printing on A4 · Keep" warning goes away once chosen.
 */
export function chooseA3Paper(file: StoredFile, print: ExpressPrint, choice: "a3" | "a4"): ExpressPrint {
  const next = changePrint(
    file,
    print,
    choice === "a4" ? { paper: "a4", layout: "fit_to_paper", a3Choice: "a4" } : { paper: "a3", a3Choice: "a3" },
  );
  if (
    choice === "a4" &&
    expressWarnings(file, next).some((warning) => warning.code === "paper_size_mismatch") &&
    !next.acceptedWarnings.includes("paper_size_mismatch")
  ) {
    return { ...next, acceptedWarnings: [...next.acceptedWarnings, "paper_size_mismatch"] };
  }
  return next;
}

export type ExpressChoices = {
  prints: ExpressPrint[];
  supplierId: string | null;
  /** Set when GRIDGO picks ("Just print it"); the shop is then the draft's answer. */
  fareLimit?: ExpressFareLimit | null;
  fulfilment: ExpressFulfilment;
  dropoff: { lat: number; lng: number; label?: string | null } | null;
  /** "Shops only" / "Verified only": they bind GRIDGO's own pick, so they are part of its draft. */
  filters?: { shopsOnly: boolean; verifiedOnly: boolean } | null;
  /** Design links sent beside the files (`lib/expressDesignLinks.ts`): a new set is a new draft. */
  links?: ArtworkLink[];
};

/**
 * The "Looks right" tick belongs to one exact set of choices. gridgo-api
 * fingerprints files, print settings, shop and fulfilment the same way, and
 * refuses checkout (`409 express_preview_required`) when they moved, so any
 * change clears the tick.
 */
export function choicesKey(choices: ExpressChoices): string {
  return JSON.stringify({
    prints: choices.prints.map((print) => [
      print.fileId,
      print.copies,
      print.pageRange ?? "",
      print.paper,
      print.colour,
      print.sides,
      print.layout,
      print.note.trim(),
      [...print.acceptedWarnings].sort(),
      print.product,
      print.colourMode,
      print.colourMode === "choose" ? print.colourPages.trim() : "",
      print.orientation,
      print.product === "plans" ? [print.planType, print.planSize, print.planColour] : null,
    ]),
    supplierId: choices.fareLimit ? null : choices.supplierId,
    fareLimit: choices.fareLimit ?? null,
    filters: choices.fareLimit ? [Boolean(choices.filters?.shopsOnly), Boolean(choices.filters?.verifiedOnly)] : null,
    fulfilment: choices.fulfilment,
    dropoff: choices.fulfilment === "delivery" && choices.dropoff
      ? [choices.dropoff.lat, choices.dropoff.lng, choices.dropoff.label ?? ""]
      : null,
    // Only when there are any, so every key from before links reads the same.
    ...(choices.links?.length ? { links: choices.links.map((link) => [link.formatCode, link.url]) } : {}),
  });
}

/**
 * What "Looks right" vouches for: the preview — files and their print
 * settings — not the printer or the place. Picking a printer after Preview
 * must not take the tick away; checkout still sends the current draft's own
 * confirmation, which is what gridgo-api fingerprints.
 */
export function previewKey(prints: ExpressPrint[]): string {
  return choicesKey({ prints, supplierId: null, fulfilment: "pickup", dropoff: null });
}

export function looksRightHolds(tickedKey: string | null, choices: Pick<ExpressChoices, "prints"> & Partial<ExpressChoices>): boolean {
  return tickedKey != null && tickedKey === previewKey(choices.prints);
}

/** Every file's open warning (and any A3 paper choice) must be settled before the tick can be given. */
export function canTickLooksRight(files: StoredFile[], prints: ExpressPrint[], offersA3 = true): boolean {
  if (!prints.length) return false;
  return prints.every((print) => {
    const file = files.find((row) => row.fileId === print.fileId);
    return file != null && !needsA3Choice(file, print, offersA3) && openWarnings(file, print).length === 0;
  });
}

/**
 * The shop sheet's order. gridgo-api sorts the same way (`expressShopList`);
 * the sheet reads one list and re-sorts it on the phone so switching sort is
 * instant. Ties go to the nearer shop. The first New shop is placed second in
 * the two non-distance sorts so a new shop is seen without jumping the best.
 */
export function sortExpressShops(shops: ExpressShop[], sort: ExpressShopSort): ExpressShop[] {
  const rows = [...shops].sort((a, b) =>
    (sort === "top_rated"
      ? (b.rating?.average ?? 0) - (a.rating?.average ?? 0)
      : sort === "fewest_jobs"
        ? a.jobsAhead - b.jobsAhead
        : 0)
    || a.distanceMeters - b.distanceMeters
    || a.supplierId.localeCompare(b.supplierId));
  if (sort !== "nearest" && rows.length > 1) {
    const index = rows.findIndex((row) => row.isNew);
    if (index >= 0) {
      const [row] = rows.splice(index, 1);
      rows.splice(1, 0, row);
    }
  }
  return rows;
}

export function distanceLabel(meters: number): string {
  if (meters < 1000) return `${Math.max(50, Math.round(meters / 50) * 50)} m`;
  return `${(meters / 1000).toFixed(meters < 10_000 ? 1 : 0)} km`;
}

/** Walking time is only shown for short pick-up walks (under 1 km and at most 12 min). */
export const WALK_TIME_MAX_METERS = 1000;
/** Equivalent walking-minute cap (1 km at ~80 m/min). */
export const WALK_TIME_MAX_MINUTES = 12;

/**
 * Single rule for Express walking times everywhere a card, pickup point, or
 * "on my way" status shows a walk estimate: short pick-up walks only (under
 * 1 km when distance is known, and at most 12 min); never for delivery, never
 * for farther shops (so 5.2 km never says "65 min walk").
 */
export function pickupWalkWords(input: {
  fulfilment: ExpressFulfilment;
  distanceMeters?: number | null;
  walkingTimeMinutes: number | null | undefined;
  /** Prefix with "~" (used on the "knows you're coming" tracker line). */
  approximate?: boolean;
}): string | null {
  if (input.fulfilment !== "pickup") return null;
  const { distanceMeters, walkingTimeMinutes } = input;
  if (distanceMeters != null) {
    if (!Number.isFinite(distanceMeters) || distanceMeters < 0 || distanceMeters >= WALK_TIME_MAX_METERS) {
      return null;
    }
  }
  if (walkingTimeMinutes == null || !Number.isFinite(walkingTimeMinutes) || walkingTimeMinutes < 0) {
    return null;
  }
  if (input.approximate && walkingTimeMinutes <= 0) return null;
  const rounded = Math.round(walkingTimeMinutes);
  if (rounded > WALK_TIME_MAX_MINUTES) return null;
  const minutes = Math.max(1, rounded);
  return input.approximate ? `~${minutes} min walk` : `${minutes} min walk`;
}

/** Printed pages for one file: selected pages × copies. Duplex does not change the count. */
export function printedPages(totalPages: number, print: ExpressPrint): number {
  return selectedPages(totalPages, print.pageRange) * print.copies;
}

/** How many pages a range selects; an invalid range selects none. */
export function selectedPages(total: number, range: string | null): number {
  if (!range || !range.trim()) return total;
  const intervals: [number, number][] = [];
  for (const part of range.split(",")) {
    const match = /^\s*([1-9]\d*)\s*(?:-\s*([1-9]\d*)\s*)?$/.exec(part);
    if (!match) return 0;
    const start = Number(match[1]);
    const end = Number(match[2] ?? match[1]);
    if (start > end || end > total) return 0;
    intervals.push([start, end]);
  }
  intervals.sort((a, b) => a[0] - b[0]);
  let count = 0;
  let last = 0;
  for (const [start, end] of intervals) {
    const from = Math.max(start, last + 1);
    if (end >= from) count += end - from + 1;
    last = Math.max(last, end);
  }
  return count;
}

/** The one-line summary a folded settings row shows. */
export function printSummary(print: ExpressPrint, totalPages: number | null): {
  pages: string;
  paper: string;
  printAs: string;
  layout: string;
  note: string;
} {
  return {
    pages: print.pageRange ? `Pages ${print.pageRange}` : totalPages ? `All ${totalPages}` : "All",
    paper: paperLabel(print.paper),
    printAs: `${print.colour === "bw" ? "B&W" : "Colour"}, ${print.sides === "one" ? "one side" : "two sides"}`,
    layout: layoutLabel(print.layout),
    note: print.note.trim() ? print.note.trim() : "None",
  };
}

/** Paper in millimetres, portrait. */
export const PAPER_MM: Record<ExpressPaper, { width: number; height: number }> = {
  a4: { width: 210, height: 297 },
  short: { width: 215.9, height: 279.4 },
  long: { width: 215.9, height: 330.2 },
  a3: { width: 297, height: 420 },
};

/** Fit to page leaves the printer's usual margin. */
const FIT_MARGIN = 0.05;

/**
 * Where the first page lands on the sheet, as shares of the sheet's width and
 * height. Fit to page scales it inside the margin; actual size keeps the
 * file's millimetres, centred or from the top-left corner, and may run off
 * the paper (that is what the paper warning is for). With no size read, the
 * page is drawn as if it matched the paper.
 */
export function artworkBox(
  paper: ExpressPaper,
  layout: ExpressLayout,
  fileSize: { widthMilli: number; heightMilli: number } | null,
  landscape = false,
): { left: number; top: number; width: number; height: number } {
  const portrait = PAPER_MM[paper];
  const sheet = landscape ? { width: portrait.height, height: portrait.width } : portrait;
  const file = fileSize && fileSize.widthMilli > 0 && fileSize.heightMilli > 0
    ? { width: fileSize.widthMilli / 1000, height: fileSize.heightMilli / 1000 }
    : sheet;
  if (layout === "fit_to_paper") {
    const room = { width: sheet.width * (1 - 2 * FIT_MARGIN), height: sheet.height * (1 - 2 * FIT_MARGIN) };
    const scale = Math.min(room.width / file.width, room.height / file.height);
    const width = (file.width * scale) / sheet.width;
    const height = (file.height * scale) / sheet.height;
    return { left: (1 - width) / 2, top: (1 - height) / 2, width, height };
  }
  const width = file.width / sheet.width;
  const height = file.height / sheet.height;
  if (layout === "actual_size_centered") return { left: (1 - width) / 2, top: (1 - height) / 2, width, height };
  return { left: 0, top: 0, width, height };
}

/** "Ready 2:15 PM" today, "Ready Fri 9:00 AM" otherwise, in Davao time. Null without a promise. */
export function readyLine(readyAt: string | null | undefined, now: Date = new Date()): string | null {
  if (!readyAt) return null;
  const date = new Date(readyAt);
  if (Number.isNaN(date.getTime())) return null;
  const zone = { timeZone: "Asia/Manila" } as const;
  // en-US keeps AM/PM uppercase on Android Hermes, matching orderTracker's clockOf.
  const time = date.toLocaleTimeString("en-US", { ...zone, hour: "numeric", minute: "2-digit" });
  const sameDay = date.toLocaleDateString("en-CA", zone) === now.toLocaleDateString("en-CA", zone);
  return sameDay ? `Ready ${time}` : `Ready ${date.toLocaleDateString("en-US", { ...zone, weekday: "short" })} ${time}`;
}

/**
 * The amount a pay sheet may ask for, or null. Zero, a negative or a missing
 * figure is never an amount to pay: an Express order with no shop has no
 * quote, and reading that as ₱0.00 is what showed a pay sheet nobody could
 * use (9BA29059).
 */
export function payableMinor(quote: { downpaymentMinor?: number | null } | null | undefined): number | null {
  const amount = quote?.downpaymentMinor;
  return typeof amount === "number" && Number.isFinite(amount) && amount > 0 ? amount : null;
}

/**
 * The time GRIDGO gives an Express shop to accept (`acceptWindowSeconds`), in
 * plain words: "1 minute", "2 minutes", "90 seconds".
 */
export function acceptWindowWords(seconds: number): string {
  if (seconds >= 60 && seconds % 60 === 0) {
    const minutes = seconds / 60;
    return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  }
  return `${seconds} seconds`;
}

/** What to do when no Express shop is open for this order. One calm line. */
export function noExpressShopLine(fulfilment: ExpressFulfilment): string {
  return fulfilment === "pickup"
    ? "No Express shop is open near you right now. Choose Deliver, or try again later."
    : "No Express shop can deliver here right now. Choose another place, or try again later.";
}

/** Why the Pay step cannot ask for money: still settling, stopped, or the draft's own error. */
export type ExpressPayBlock = { line: string; kind: "wait" | "no_shop" | "stop" | "error" };

/**
 * Why the Pay step cannot ask for money yet, or null once it can: a place, a
 * shop (or GRIDGO's pick), a ready draft and a real amount, in that order.
 * Until then the payment row and the QR stay shut and `line` says why. A
 * `stop` or `no_shop` will not clear by waiting, so it is said before anyone
 * taps (the shop row carries `no_shop` itself).
 */
export function expressPayBlocker(input: {
  place: boolean;
  fulfilment: ExpressFulfilment;
  /** "Who prints it?" picked the printer on the step before. */
  withPrinter: boolean;
  /** The shop list's length, null while it has not been read. Older flow only. */
  shopCount: number | null;
  /** A shop, or GRIDGO's pick, is set. */
  shopChosen: boolean;
  draft: "idle" | "loading" | "ready" | "error";
  draftMessage?: string | null;
  amountMinor: number | null;
  /** False when nothing is paid now: a voucher covers it, or the shop accepts first. */
  asksPayment?: boolean;
}): ExpressPayBlock | null {
  if (!input.place) return { line: "Set where you are first.", kind: "wait" };
  if (!input.withPrinter && input.shopCount === 0) return { line: noExpressShopLine(input.fulfilment), kind: "no_shop" };
  if (!input.shopChosen) {
    if (input.withPrinter) return { line: "Choose who prints it first.", kind: "wait" };
    return { line: input.shopCount == null ? "Finding shops…" : "Choose a shop first.", kind: "wait" };
  }
  if (input.draft === "error") return { line: input.draftMessage || "GRIDGO could not price this. Try again.", kind: "error" };
  if (input.draft !== "ready") return { line: "Waiting for the price.", kind: "wait" };
  if (input.asksPayment !== false && input.amountMinor == null) {
    return { line: "GRIDGO has no price for this yet. Try again in a moment.", kind: "stop" };
  }
  return null;
}
