/**
 * "Who prints it?" (gridgo-client#449, report B26328C8). What the printer
 * read's errors mean, which papers are priced per shop, and the A3 payment
 * countdown. The map's own rules are `lib/printerMap.ts`.
 */

import { ApiError } from "@/lib/api";
import type { ExpressPrint } from "@/lib/express";

/** The code GRIDGO refused with, wherever the error carries it. */
export function apiErrorCode(error: unknown): string | null {
  if (error instanceof ApiError) {
    const body = error.body as { error?: unknown } | null;
    if (body && typeof body === "object" && typeof body.error === "string") return body.error;
    return error.message || null;
  }
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : null;
}

/**
 * An API without the printer choice: the route is missing (404 `not_found`
 * or 405). The screen then steps aside and the older shop sheet stays.
 */
export function printerChoiceMissing(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.status === 405) return true;
  return error.status === 404 && ["not_found", "HTTP 404"].includes(error.message);
}

/** A3 and Plans are priced by each shop, picked by the client and paid after the shop accepts. */
export function usesShopPrices(prints: (Pick<ExpressPrint, "paper"> & Partial<Pick<ExpressPrint, "product">>)[]): boolean {
  return prints.some((print) => print.paper === "a3" || print.product === "plans");
}

/** What "Just print it" says when GRIDGO found nobody within the limit. */
export const NO_PRINTER_WITHIN_LIMIT = "No open printer fits that fare limit. Allow a farther one, or pick a printer below.";
export const A3_PICK_YOURSELF = "A3 is priced by each shop. Pick the printer and price you want below.";

/** "Pay within 4:59" — seconds left before an A3 payment window closes; null once it closed. */
export function payCountdown(payBy: string | null | undefined, now: number): { label: string; seconds: number } | null {
  if (!payBy) return null;
  const left = Date.parse(payBy) - now;
  if (!Number.isFinite(left) || left <= 0) return null;
  const seconds = Math.ceil(left / 1000);
  return { label: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`, seconds };
}
