/**
 * Express Documents A3 paper prompt (gridgo-client#601): pure helpers for the
 * one-line question, the A3/A4 quote variants, and the price line shown on
 * each button. Every peso comes from the existing `POST /express/shops`
 * near-you read (`loadFromPrice`); nothing here invents a figure.
 */

import type { ExpressPrint } from "@/lib/express";
import { pinPesos } from "@/lib/printerMap";
import type { FromPrice } from "@/store/express";

export const A3_PRINT_LABEL = "Print on A3";
export const A4_SHRINK_LABEL = "Shrink to fit A4";
export const A3_SHOP_PRICES_LINE = "Shop prices it";

/** One-line prompt above the two buttons, for all-A3 vs mixed-size files. */
export function a3QuestionLine(kind: "all" | "mixed"): string {
  return kind === "mixed" ? "Some pages are A3. How should it print?" : "This file is A3. How should it print?";
}

/**
 * The two paper variants whose near-you totals are read for the two buttons:
 * full-size A3 vs shrink to fit A4.
 */
export function a3PaperVariants(prints: ExpressPrint[], fileId: string): { a3: ExpressPrint[]; a4: ExpressPrint[] } {
  const swap = (change: Partial<ExpressPrint>) =>
    prints.map((row) => (row.fileId === fileId ? { ...row, ...change } : row));
  return {
    a3: swap({ paper: "a3" }),
    a4: swap({ paper: "a4", layout: "fit_to_paper" }),
  };
}

/**
 * The price line shown directly on the "Print on A3" or "Shrink to fit A4"
 * button. When no nearby shop lists an A3 price (shops price A3 themselves),
 * the A3 button says "Shop prices it" instead of inventing a figure. When live
 * pricing is unavailable (for example an older API without per-page preview),
 * neither button stays on "Checking price…".
 */
export function a3ButtonPrice(
  paper: "a3" | "a4",
  price: FromPrice | undefined,
  context: { hasPlace: boolean; locating: boolean; previewError: boolean; sample: boolean; canPrice?: boolean },
): string {
  if (price?.status === "ready") {
    if (price.minor != null) return `From ${pinPesos(price.minor)}`;
    return paper === "a3" ? A3_SHOP_PRICES_LINE : "No shop nearby";
  }
  if (price?.status === "loading") return "Checking price…";
  if (price?.status === "error" || context.previewError) return "Could not check";
  if (context.canPrice === false) return paper === "a3" ? A3_SHOP_PRICES_LINE : "Priced next";
  if (!context.sample && (context.locating || context.hasPlace)) return "Checking price…";
  return "Priced next";
}
