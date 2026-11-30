import type { ExpressPreviewPage, StoredFile } from "@/lib/api";
import { defaultPrintV2, type ExpressPrint } from "@/lib/express";
import { geometryKey, specKey } from "@/lib/expressPreview";
import { fromKey, useExpress, type FromPrice } from "@/store/express";

/** Invented sample files for the one-screen Preview (gridgo-client#480). */
export const REPORT_FILE = {
  fileId: "file_report",
  originalFilename: "Sample-Report.pdf",
  state: "ready",
  detectedContentType: "application/pdf",
  detected: { pageCount: 12, pageSize: "A4", widthMilli: 210000, heightMilli: 297000 },
} as StoredFile;

export const QUOTE_FILE = {
  fileId: "file_quote",
  originalFilename: "Sample-Quotation.pdf",
  state: "ready",
  detectedContentType: "application/pdf",
  detected: { pageCount: 1, pageSize: "Legal", widthMilli: 215900, heightMilli: 355600 },
} as StoredFile;

export const PLAN_FILE = {
  fileId: "file_plan",
  originalFilename: "Sample-Plan.pdf",
  state: "ready",
  detectedContentType: "application/pdf",
  detected: { pageCount: 1, pageSize: null, widthMilli: 609600, heightMilli: 914400 },
} as unknown as StoredFile;

export const PLACE = { lat: 7.07, lng: 125.6, label: "Sample Dorm", addressId: "addr_1" };

/** Twelve pages: 5 and 12 light colour, 8 full colour, the rest B&W. */
export const REPORT_PAGES: ExpressPreviewPage[] = Array.from({ length: 12 }, (_, index) => {
  const page = index + 1;
  const strongColourBps = page === 8 ? 6000 : page === 5 || page === 12 ? 900 : 0;
  return { page, strongColourBps, measuredTier: strongColourBps === 0 ? "bw" : strongColourBps <= 2500 ? "light" : "full" };
});

/** Seeds the Preview step with one file, GRIDGO's measured pages and the given "from" totals. */
export function seedPreview({
  file = REPORT_FILE,
  print: change = {},
  pages = REPORT_PAGES,
  prices = [],
  view,
}: {
  file?: StoredFile;
  print?: Partial<ExpressPrint>;
  pages?: ExpressPreviewPage[] | null;
  prices?: { prints: Partial<ExpressPrint>; minor: number | null }[];
  view?: "settings" | "pages";
} = {}) {
  useExpress.getState().reset();
  const print = { ...defaultPrintV2(file), ...change };
  const where = { place: PLACE, fulfilment: "pickup" as const };
  const fromPrices: Record<string, FromPrice> = {};
  for (const row of prices) fromPrices[fromKey([{ ...print, ...row.prints }], where)] = { status: "ready", minor: row.minor };
  useExpress.setState({
    step: "preview",
    whoPrints: "on",
    files: [file],
    prints: [print],
    activeFileId: file.fileId,
    place: PLACE,
    fulfilment: "pickup",
    previewView: view ?? ((file.detected?.pageCount ?? 1) > 1 && print.product === "documents" ? "pages" : "settings"),
    previews: pages
      ? { [specKey(print)]: { fileId: file.fileId, analysisKey: "a".repeat(64), status: "ready", outputFileId: "file_output", pages } }
      : {},
    measures: pages ? { [geometryKey(print)]: pages } : {},
    fromPrices,
  });
  return print;
}
