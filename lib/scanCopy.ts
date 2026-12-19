/**
 * Pure domain helpers for Scan and Copy (paper-original drop-off orders).
 *
 * Everything client-facing sits behind `settings.scanAndCopy.enabled`.
 * When off, nothing changes for existing Express, regular or Add-products flows.
 */

import * as api from "@/lib/api";
import type { ExpressFulfilment, ExpressPrint, ExpressShop } from "@/lib/express";

export const PAPER_ORIGINAL_FILE_ID = "__paper_original__";
export const SCAN_COPY_MIN_SHEETS = 1;
export const SCAN_COPY_MAX_SHEETS = 500;

export type PaperOriginal = {
  size: api.ScanCopyOriginalSize;
  sheets: number;
  /** Optional YYYY-MM-DD when opened from "Plan it for later"; null from ASAP. */
  scheduledDate: string | null;
};

export const SCAN_COPY_SIZES: readonly {
  value: api.ScanCopyOriginalSize;
  label: string;
  product: "documents" | "plans";
  defaultPaper: ExpressPrint["paper"];
  defaultPlanSize: ExpressPrint["planSize"];
}[] = [
  { value: "a4", label: "A4", product: "documents", defaultPaper: "a4", defaultPlanSize: "a2" },
  { value: "a3", label: "A3", product: "documents", defaultPaper: "a3", defaultPlanSize: "a2" },
  { value: "a1", label: "A1", product: "plans", defaultPaper: "a4", defaultPlanSize: "a1" },
  { value: "20x30", label: "20 × 30 in", product: "plans", defaultPaper: "a4", defaultPlanSize: "20x30" },
  { value: "24x36", label: "24 × 36 in", product: "plans", defaultPaper: "a4", defaultPlanSize: "24x36" },
  { value: "other", label: "Other", product: "plans", defaultPaper: "a4", defaultPlanSize: "24x36" },
] as const;

export function scanCopyOn(settings?: Pick<api.PlatformSettings, "scanAndCopy"> | null): boolean {
  return settings?.scanAndCopy?.enabled === true;
}

export function originalSizeOption(size: string) {
  return SCAN_COPY_SIZES.find((row) => row.value === size) ?? SCAN_COPY_SIZES[0];
}

export function originalSizeLabel(size: string): string {
  return SCAN_COPY_SIZES.find((row) => row.value === size)?.label ?? size.toUpperCase();
}

export function clampScanCopySheets(sheets: number): number {
  if (!Number.isFinite(sheets)) return SCAN_COPY_MIN_SHEETS;
  return Math.min(SCAN_COPY_MAX_SHEETS, Math.max(SCAN_COPY_MIN_SHEETS, Math.round(sheets)));
}

/**
 * Default ExpressPrint record for a paper original so Preview keeps its exact
 * layout and controls (Documents/Plans, paper/plan size, colour, sides, copies, note).
 */
export function paperOriginalDefaultPrint(original: PaperOriginal, prior?: ExpressPrint | null): ExpressPrint {
  const opt = originalSizeOption(original.size);
  const product = opt.product;
  return {
    fileId: PAPER_ORIGINAL_FILE_ID,
    copies: prior?.copies ?? 1,
    pageRange: null,
    paper: opt.defaultPaper,
    colour: prior?.colour ?? "bw",
    colourMode: prior?.colourMode === "choose" ? "auto" : (prior?.colourMode ?? "all_bw"),
    colourPages: "",
    sides: product === "plans" ? "one" : (prior?.sides ?? "one"),
    layout: prior?.layout ?? "fit_to_paper",
    orientation: prior?.orientation ?? "auto",
    product,
    planType: prior?.planType ?? "whiteprint",
    planSize: opt.defaultPlanSize,
    planColour: prior?.planColour ?? "bw",
    switchedToPlans: false,
    note: prior?.note ?? "",
    acceptedWarnings: [],
    a3Choice: opt.defaultPaper === "a3" ? "a3" : null,
  };
}

/**
 * Synthetic StoredFile passed to Preview helpers so `filePageCount(file)` equals
 * `original.sheets` and no file-download or thumbnail request is ever issued.
 */
export function paperOriginalSyntheticFile(original: PaperOriginal): api.StoredFile {
  return {
    fileId: PAPER_ORIGINAL_FILE_ID,
    originalFilename: `Paper original (${originalSizeLabel(original.size)})`,
    declaredContentType: "application/pdf",
    detectedContentType: "application/pdf",
    size: 0,
    purpose: "artwork",
    state: "ready",
    ownerId: "",
    createdAt: "",
    readyAt: null,
    references: [],
    detected: {
      kind: "pdf",
      pageCount: original.sheets,
      pixelWidth: null,
      pixelHeight: null,
      dpi: null,
      measureUnit: null,
      widthMilli: null,
      heightMilli: null,
      pageSize: originalSizeLabel(original.size),
      orientation: null,
    },
  };
}

/** Map a `POST /scan-copy/shops` entry onto `ExpressShop` so PrinterStep keeps its exact layout. */
export function scanCopyShopToExpressShop(shop: api.ScanCopyShop): ExpressShop {
  const totalPrints = Math.max(1, shop.quote.totalPrints || 1);
  const perPageMinor = Math.ceil(shop.quote.clientItemSubtotalMinor / totalPrints);
  return {
    supplierId: shop.supplierId,
    catalogItemIds: [shop.catalogItemId],
    name: shop.name,
    address: shop.address,
    location: shop.location,
    distanceMeters: shop.distanceMeters,
    rating: shop.rating,
    jobsAhead: shop.jobsAhead,
    readyAt: null,
    isNew: !shop.rating,
    busy: shop.jobsAhead >= 5,
    printerType: "shop",
    verified: shop.verified,
    verificationLevel: shop.verificationLevel,
    isOpenNow: shop.isOpenNow,
    selectable: shop.selectable,
    openStatus: shop.isOpenNow ? "open" : "closed",
    zone: shop.zone,
    deliveryFeeMinor: shop.deliveryFeeMinor,
    deliveryFareMinor: shop.deliveryFeeMinor,
    walkingTimeMinutes: shop.walkingTimeMinutes,
    barangay: null,
    distanceApproximate: false,
    paymentTiming: "checkout",
    quote: {
      totalMinor: shop.quote.totalMinor,
      clientItemSubtotalMinor: shop.quote.clientItemSubtotalMinor,
      printingMinor: shop.quote.clientItemSubtotalMinor,
      gridgoFeeMinor: 0,
      deliveryFeeMinor: shop.quote.deliveryFeeMinor,
      downpaymentMinor: shop.quote.totalMinor,
    } as api.ExpressQuote,
    price: {
      totalMinor: shop.quote.totalMinor,
      printedPages: totalPrints,
      perPageMinor,
      perPageMixed: false,
    },
    scanCopy: {
      supplierServiceId: shop.supplierServiceId,
      catalogItemId: shop.catalogItemId,
      maxScanWidthMm: shop.maxScanWidthMm,
      hoursLabel: shop.hoursLabel,
      openUntil: shop.openUntil,
      readyNote: shop.readyNote,
      sheets: shop.quote.sheets,
      copies: shop.quote.copies,
      totalPrints: shop.quote.totalPrints,
      clientItemSubtotalMinor: shop.quote.clientItemSubtotalMinor,
      deliveryFeeMinor: shop.quote.deliveryFeeMinor,
      totalMinor: shop.quote.totalMinor,
    },
  };
}

/** Build the request body shared by `POST /scan-copy/shops` and `POST /scan-copy/orders`. */
export function scanCopyRequestBody(input: {
  paperOriginal: PaperOriginal;
  print: ExpressPrint;
  fulfilment: ExpressFulfilment;
  place: { lat: number; lng: number; label: string; addressId: string | null };
  sort?: api.ExpressPrinterSort;
}): api.ScanCopyShopsBody {
  const { paperOriginal, print, fulfilment, place, sort } = input;
  const isPlan = print.product === "plans";
  const printPaper = isPlan ? print.planSize : print.paper;
  const colour: "bw" | "colour" = isPlan
    ? (print.planType === "whiteprint" && print.planColour === "colour" ? "colour" : "bw")
    : (print.colourMode === "all_bw" ? "bw" : "colour");
  const sides: "one" | "two" = isPlan ? "one" : print.sides;
  const scheduledDate = paperOriginal.scheduledDate ?? null;
  const apiSort: "nearest" | "cheapest" | "top_rated" =
    sort === "cheapest" || sort === "lowest_price"
      ? "cheapest"
      : sort === "top_rated"
        ? "top_rated"
        : "nearest";
  return {
    originalSize: paperOriginal.size,
    sheets: paperOriginal.sheets,
    copies: print.copies,
    printPaper,
    colour,
    sides,
    ...(isPlan ? { planType: print.planType } : {}),
    fulfillmentMode: fulfilment,
    location: { lat: place.lat, lng: place.lng, label: place.label },
    ...(fulfilment === "delivery" ? { dropoff: { lat: place.lat, lng: place.lng, label: place.label } } : {}),
    timingMode: scheduledDate ? "scheduled" : "asap",
    ...(scheduledDate ? { scheduledDate } : {}),
    sort: apiSort,
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Formats `YYYY-MM-DD` as e.g. `Dec 22`. */
export function formatScheduledDay(isoDate: string | null | undefined): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate ?? "";
  const [, mm, dd] = isoDate.split("-");
  const month = MONTHS[Number(mm) - 1] ?? mm;
  return `${month} ${Number(dd)}`;
}

/** Formats an ISO timestamp in Manila time (+08:00) as `today 4:00 PM` or `Dec 22, 4:00 PM`. */
export function formatDropOffReadyTime(iso: string | null | undefined, nowMs = Date.now()): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const offsetMs = 8 * 60 * 60 * 1000;
  const target = new Date(ms + offsetMs);
  const now = new Date(nowMs + offsetMs);
  const sameDay =
    target.getUTCFullYear() === now.getUTCFullYear() &&
    target.getUTCMonth() === now.getUTCMonth() &&
    target.getUTCDate() === now.getUTCDate();
  const hours24 = target.getUTCHours();
  const mins = target.getUTCMinutes();
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const timeStr = `${hours12}:${String(mins).padStart(2, "0")} ${period}`;
  if (sameDay) return `today ${timeStr}`;
  const month = MONTHS[target.getUTCMonth()] ?? "";
  return `${month} ${target.getUTCDate()}, ${timeStr}`;
}

/** Subtitle for the "Paid" step in the 5-step drop-off timeline (e.g. `₱284 · QR Ph`). */
export function dropOffPaidSubtitle(order: api.Order): string {
  const totalMinor = order.scanCopy?.pricing?.clientTotalMinor ?? order.totalMinor;
  const amount =
    totalMinor == null
      ? null
      : totalMinor % 100 === 0
        ? `₱${Math.round(totalMinor / 100).toLocaleString("en-PH")}`
        : api.formatPhp(totalMinor);
  const provider = order.scanCopy?.walletProvider
    ? order.scanCopy.walletProvider
    : order.paymentMethod === "qr_manual" || !order.paymentMethod
      ? "QR Ph"
      : order.paymentMethod;
  return [amount, provider].filter(Boolean).join(" · ");
}

/** Subtitle for the "Drop off your original" step (e.g. `3 sheets, A1. Ready today 4:00 PM after drop-off`). */
export function dropOffStepSubtitle(order: api.Order, nowMs = Date.now()): string {
  const sc = order.scanCopy;
  if (!sc) return "";
  const sheetsText = `${sc.sheets} ${sc.sheets === 1 ? "sheet" : "sheets"}, ${sc.originalSizeLabel || originalSizeLabel(sc.originalSize)}`;
  if (sc.originalReceivedAt) {
    return `${sheetsText}. Original received at the shop`;
  }
  const readyLabel = formatDropOffReadyTime(sc.readyBy ?? order.promiseBy, nowMs);
  if (readyLabel) {
    return `${sheetsText}. Ready ${readyLabel} after drop-off`;
  }
  if (sc.scheduledDate) {
    return `${sheetsText}. Scheduled for ${formatScheduledDay(sc.scheduledDate)}`;
  }
  return `${sheetsText}. Same-day ready time set after drop-off`;
}

/** Normalizes the 5 steps from the API or derives them if absent. */
export function dropOffSteps(order: api.Order): api.ScanCopyStep[] {
  const existing = order.scanCopy?.steps;
  if (Array.isArray(existing) && existing.length === 5) return existing;
  const sc = order.scanCopy;
  const paid = Boolean(sc?.paidAt || order.paymentStatus === "paid");
  const received = Boolean(sc?.originalReceivedAt);
  const ready = Boolean(sc?.readyAt || ["ready_for_dispatch", "out_for_delivery", "delivered", "completed", "payout_released"].includes(order.state));
  const returned = Boolean(sc?.originalReturned || sc?.originalReturnedAt);
  const pickup = order.fulfillmentMode !== "delivery";
  const readyLabel = pickup ? "Ready for pickup" : "Ready for delivery";
  return [
    { key: "paid", label: "Paid", state: paid ? "done" : "current" },
    { key: "dropoff", label: "Drop off your original", state: !paid ? "upcoming" : received ? "done" : "current" },
    { key: "scanning", label: "Scanning and printing", state: !received ? "upcoming" : ready ? "done" : "current" },
    { key: "ready", label: readyLabel, state: !ready ? "upcoming" : returned ? "done" : "current" },
    { key: "returned", label: "Original returned to you", state: returned ? "done" : "upcoming" },
  ];
}
