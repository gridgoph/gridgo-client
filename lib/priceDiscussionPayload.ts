/*
  Readers for an Express price discussion and its price card (report 14BC3220,
  gridgo-api `docs/EXPRESS_API.md#price-discussion`). No run-time imports, so
  lib/api.ts and lib/expressChatPayload.ts can use them without a cycle; the
  rules and words live in lib/priceDiscussion.ts.
*/

import type {
  ExpressPriceChange,
  ExpressPriceDiscussion,
  ExpressPriceDiscussionStatus,
  ExpressPriceOffer,
  ExpressPriceSide,
  ExpressProductUnit,
} from "@/lib/api";

type Raw = Record<string, unknown>;

const STATUSES: readonly ExpressPriceDiscussionStatus[] = [
  "discussing",
  "price_sent",
  "agreed",
  "lowered",
  "disagreed",
  "timed_out",
  "declined",
  "cancelled",
];

function obj(value: unknown): Raw | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function minor(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** `product` as GRIDGO sends it; the unit defaults to a page, the count to unknown. */
export function readExpressProduct(raw: unknown): ExpressProductUnit | null {
  const row = obj(raw);
  if (!row) return null;
  const count = typeof row.unitCount === "number" && Number.isSafeInteger(row.unitCount) && row.unitCount > 0 ? row.unitCount : null;
  return {
    type: str(row.type),
    code: str(row.code),
    unit: str(row.unit) ?? "page",
    unitCount: count,
    requiresManualSelection: row.requiresManualSelection === true,
  };
}

function readSide(raw: unknown): ExpressPriceSide | null {
  const row = obj(raw);
  const printing = minor(row?.printingMinor);
  if (!row || printing == null) return null;
  return { printingMinor: printing, perUnitMinor: minor(row.perUnitMinor), gridgoFeeMinor: minor(row.gridgoFeeMinor) };
}

/** A price card; null when it cannot be read whole (no id, new price or total). */
export function readPriceOffer(raw: unknown): ExpressPriceOffer | null {
  const row = obj(raw);
  const id = str(row?.id);
  const newPrice = readSide(row?.newPrice);
  const total = minor(row?.totalMinor);
  if (!row || !id || !newPrice || total == null) return null;
  return {
    id,
    source: str(row.source),
    product: readExpressProduct(row.product),
    sentAt: str(row.sentAt),
    reason: str(row.reason),
    note: str(row.note),
    oldPrice: readSide(row.oldPrice),
    newPrice,
    extrasMinor: minor(row.extrasMinor),
    deliveryFeeMinor: minor(row.deliveryFeeMinor),
    totalMinor: total,
  };
}

/** One applied price change (gridgo-api#570); null when it cannot be read whole. */
export function readPriceChange(raw: unknown): ExpressPriceChange | null {
  const row = obj(raw);
  const id = str(row?.id);
  const newPrinting = minor(row?.newPrintingMinor);
  const newTotal = minor(row?.newTotalMinor);
  const direction = str(row?.direction);
  if (!row || !id || !direction || newPrinting == null || newTotal == null) return null;
  return {
    id,
    at: str(row.at),
    direction,
    oldPrintingMinor: minor(row.oldPrintingMinor),
    newPrintingMinor: newPrinting,
    perUnitMinor: minor(row.perUnitMinor),
    gridgoFeeMinor: minor(row.gridgoFeeMinor),
    extrasMinor: minor(row.extrasMinor),
    oldTotalMinor: minor(row.oldTotalMinor),
    newTotalMinor: newTotal,
  };
}

/** The price history, oldest first; rows that cannot be read are left out. */
export function readPriceChanges(raw: unknown): ExpressPriceChange[] {
  return Array.isArray(raw) ? raw.flatMap((entry) => readPriceChange(entry) ?? []) : [];
}

/** The discussion block; null for none, or one with a status this build does not know. */
export function readPriceDiscussion(raw: unknown): ExpressPriceDiscussion | null {
  const row = obj(raw);
  const status = STATUSES.find((value) => value === row?.status);
  if (!row || !status) return null;
  return {
    status,
    source: str(row.source),
    startedAt: str(row.startedAt),
    deadlineAt: str(row.deadlineAt),
    listedPrintingMinor: minor(row.listedPrintingMinor),
    product: readExpressProduct(row.product),
    offer: readPriceOffer(row.offer),
    resolvedAt: str(row.resolvedAt),
    choiceDeadlineAt: str(row.choiceDeadlineAt),
    destination: row.destination === "another_shop" || row.destination === "map" ? row.destination : null,
    ...(Array.isArray(row.priceChanges) ? { priceChanges: readPriceChanges(row.priceChanges) } : {}),
  };
}
