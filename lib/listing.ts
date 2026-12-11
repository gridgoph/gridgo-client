/**
 * A shop's listing, as the client fills it in.
 *
 * The supplier app has a read-only preview of this exact sheet — sample, price,
 * press time, before-you-order, the numbered steps, then the add-ons (see
 * `app/shop/[id]/preview.tsx` in gridgo-supplier). This module is the same
 * reading with the boxes tickable: the shop wrote the sheet, the client answers
 * it, and the price moves as they do.
 *
 * Every number here comes from the listing payload. Nothing is defaulted,
 * guessed or averaged: a shop that has not priced an option does not have that
 * option, and a listing with a required group unanswered is not orderable yet.
 */

import {
  formatPhp,
  type AcceptedFormat,
  type CatalogItem,
  type CatalogOption,
  type CatalogOptionGroup,
  type CatalogPhoto,
  type LineMeasurement,
} from "@/lib/api";
import { DOCX_CONTENT_TYPE, DOCX_MAX_MIB } from "@/lib/artworkUpload";
import { clientFromPriceMinorOf, clientAmountMinor } from "@/lib/gridgoPrice";
import { lineTotalMinor, squareUnitWord, unitWord } from "@/lib/measurement";
import { photoVariant, type PhotoSize } from "@/lib/photoLinks";
import { ARTWORK_LIMIT_LABEL } from "@/lib/upload/limits";

/** Chosen option id per group id. One per group — every group is single-select. */
export type ListingSelection = Record<string, string>;

/**
 * URI `<Image>` should load for a listing sample.
 *
 * Prefer the signed `thumbUrl` / `mediumUrl` when requested, falling back to
 * `downloadUrl`. The relative `url` (`/catalog/media/:fileId`) is metadata,
 * not image bytes — feeding it to SamplePhoto yields an empty crop-mark plate.
 */
export function samplePhotoUri(
  photo: Partial<CatalogPhoto> | null | undefined,
  size: PhotoSize = "original",
): string | null {
  return photoVariant(photo, size).url;
}

/** Cache key matching `samplePhotoUri(photo, size)`. */
export function samplePhotoCacheKey(
  photo: Partial<CatalogPhoto> | null | undefined,
  size: PhotoSize = "original",
): string | null {
  return photoVariant(photo, size).cacheKey;
}

// ---------------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------------

/** The steps a client must answer, in the shop's order. */
export function specGroups(item: CatalogItem): CatalogOptionGroup[] {
  return item.optionGroups
    .filter((group) => group.kind !== "addon")
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

/** The extras a client may skip. */
export function addOnGroups(item: CatalogItem): CatalogOptionGroup[] {
  return item.optionGroups
    .filter((group) => group.kind === "addon")
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function findOption(
  item: CatalogItem,
  optionId: string,
): { group: CatalogOptionGroup; option: CatalogOption } | null {
  for (const group of item.optionGroups) {
    const option = group.options.find((candidate) => candidate.id === optionId);
    if (option) return { group, option };
  }
  return null;
}

function selectedOption(group: CatalogOptionGroup, selection: ListingSelection): CatalogOption | undefined {
  return group.options.find((option) => option.id === selection[group.id]);
}

/** Selected option ids, in the shop's own group order. */
export function selectedOptionIds(
  item: CatalogItem,
  selection: ListingSelection,
): string[] {
  return [...specGroups(item), ...addOnGroups(item)]
    .map((group) => selectedOption(group, selection)?.id)
    .filter((id): id is string => Boolean(id));
}

/** Every required step answered. Until then there is no price to show. */
export function isSelectionComplete(
  item: CatalogItem,
  selection: ListingSelection,
): boolean {
  return firstMissingGroup(item, selection) === null;
}

/** The first step still unanswered, so the sheet can say which one. */
export function firstMissingGroup(
  item: CatalogItem,
  selection: ListingSelection,
): CatalogOptionGroup | null {
  return (
    [...specGroups(item), ...addOnGroups(item)]
      .find((group) => (group.required || Boolean(selection[group.id])) && !selectedOption(group, selection)) ?? null
  );
}

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

/**
 * What one unit costs with these options.
 *
 * Base plus every selected modifier, floored at zero — the same formula the
 * API applies (`max(0, basePriceMinor + modifiers)`), so the running total on
 * the sheet and the server's `effectivePriceMinor` agree.
 */
export function unitPriceMinor(item: CatalogItem, selection: ListingSelection): number {
  const modifiers = selectedOptionIds(item, selection).reduce((sum, id) => {
    const found = findOption(item, id);
    return sum + (found?.option.priceModifierMinor ?? 0);
  }, 0);
  return Math.max(0, item.basePriceMinor + modifiers);
}

/**
 * GRIDGO's unit price for the header, from the API's own client figures
 * (gridgo-api#132): `clientBasePriceMinor` plus each picked option's
 * `clientPriceModifierMinor`, floored at zero like the shop formula.
 *
 * Display metadata — the price of one, before tiers or sizes — never an
 * amount due; the commit bar's figure is quoted. Null when the payload is
 * older and lacks a client field, so the caller falls back to marking up.
 */
export function clientUnitDisplayMinor(item: CatalogItem, selection: ListingSelection): number | null {
  if (!Number.isSafeInteger(item.clientBasePriceMinor)) return null;
  let total = item.clientBasePriceMinor as number;
  for (const id of selectedOptionIds(item, selection)) {
    const modifier = findOption(item, id)?.option.clientPriceModifierMinor;
    if (!Number.isSafeInteger(modifier)) return null;
    total += modifier as number;
  }
  return Math.max(0, total);
}

/**
 * The commit bar's figure before every required step is answered.
 *
 * GRIDGO will not quote a configuration that is missing a required choice, but
 * the bar has always shown what this quantity comes to at the listing's own
 * rate while the client is still choosing. This is that figure at GRIDGO's
 * client rates — base, picked options, quantity tiers and size minimums, the
 * same arithmetic the bar always used — so the sheet reads as it did. Once the
 * selection is complete the quote replaces it. Null on a payload without the
 * client figures, or while a measured listing has no size.
 */
export function clientLineEstimateMinor(
  item: CatalogItem,
  quantity: number,
  measurement: LineMeasurement | null,
  selection: ListingSelection,
): number | null {
  const unit = clientUnitDisplayMinor(item, selection);
  if (unit == null) return null;
  const tiers = item.priceTiers ?? [];
  if (tiers.some((tier) => !Number.isSafeInteger(tier.clientUnitPriceMinor))) return null;
  const atClientRates: CatalogItem = {
    ...item,
    basePriceMinor: item.clientBasePriceMinor as number,
    priceTiers: tiers.map((tier) => ({ ...tier, unitPriceMinor: tier.clientUnitPriceMinor as number })),
  };
  return lineTotalMinor(atClientRates, quantity, measurement, unit);
}

/**
 * The unit price the client is shown: the shop figure plus GRIDGO's fee.
 *
 * Shop arithmetic stays in `unitPriceMinor` so the sheet and the server's
 * `effectivePriceMinor` still agree. This wrapper is the only place the
 * a non-UI consumer marks that figure up. GridgoPrice takes the shop amount.
 */
export function clientUnitPriceMinor(
  item: CatalogItem,
  selection: ListingSelection,
  serviceFeeRateBps: number,
): number {
  return clientAmountMinor(unitPriceMinor(item, selection), serviceFeeRateBps);
}

/**
 * The listing-sheet running total the client is shown.
 *
 * Priced as the shop would, then marked up — the same order checkout uses
 * (fee on the line, not a second formula on the unit).
 */
export function clientLineTotalMinor(
  item: CatalogItem,
  quantity: number,
  measurement: LineMeasurement | null,
  shopUnitPriceMinor: number,
  serviceFeeRateBps: number,
): number | null {
  const shopTotal = lineTotalMinor(item, quantity, measurement, shopUnitPriceMinor);
  if (shopTotal == null) return null;
  return clientAmountMinor(shopTotal, serviceFeeRateBps);
}

/**
 * True when a listing was saved through the shop "Add products" flow and
 * carries the server's `unitName` noun (`gridgo-api/src/add-products-projection.js`).
 */
export function isAddProductsListing(
  item: { unitName?: string | null } | null | undefined,
): item is { unitName: string } {
  return typeof item?.unitName === "string" && item.unitName.trim().length > 0;
}

const KNOWN_UNIT_NOUNS: Record<string, { singular: string; plural: string }> = {
  pc: { singular: "piece", plural: "pieces" },
  piece: { singular: "piece", plural: "pieces" },
  pack: { singular: "pack", plural: "packs" },
  box: { singular: "box", plural: "boxes" },
  set: { singular: "set", plural: "sets" },
  shirt: { singular: "shirt", plural: "shirts" },
  sheet: { singular: "sheet", plural: "sheets" },
  page: { singular: "page", plural: "pages" },
  dozen: { singular: "dozen", plural: "dozen" },
};

/**
 * Normalize a shop's `unitName`: strip any leading "per " the shop typed
 * ("per roll" -> "roll") so unit lines never say "per per roll".
 */
function normalizedUnitName(unitName: string): string {
  const trimmed = unitName.trim();
  const stripped = trimmed.replace(/^(?:per\s+)+/i, "").trim();
  return stripped || trimmed;
}

function stripTrailingPackageCount(name: string, packageQty: number | null | undefined): string {
  if (!packageQty) return name;
  const stripped = name.replace(new RegExp(`\\s+of\\s+${packageQty}$`, "i"), "").trim();
  return stripped || name;
}

function endsWithPackageCount(name: string, packageQty: number): boolean {
  return new RegExp(`\\bof\\s+${packageQty}$`, "i").test(name);
}

/** Singular and plural display words for a server `unitName`. */
export function unitDisplayNoun(
  unitName: string,
  packageQty?: number | null,
): { singular: string; plural: string } {
  const normalized = stripTrailingPackageCount(normalizedUnitName(unitName), packageQty);
  const known = KNOWN_UNIT_NOUNS[normalized.toLowerCase()];
  if (known) return known;
  if (/s$/i.test(normalized)) return { singular: normalized, plural: normalized };
  if (/(?:sh|ch|x|z)$/i.test(normalized)) return { singular: normalized, plural: `${normalized}es` };
  return { singular: normalized, plural: `${normalized}s` };
}

/**
 * What the price on the sheet is the price of — the listing's own unit, in
 * the client's words. Uses `unitName` for Add products listings and falls back
 * to the six `pricingUnit` values for legacy listings and older servers.
 */
export function unitLine(
  item: Pick<CatalogItem, "pricingUnit" | "packageQty" | "measureUnit"> & {
    unitName?: string | null;
  },
): string {
  if (isAddProductsListing(item)) {
    const raw = normalizedUnitName(item.unitName);
    if (item.pricingUnit === "per_package") {
      if (raw.toLowerCase() === "dozen" && (!item.packageQty || item.packageQty === 12)) {
        return "per dozen";
      }
      if (item.packageQty) {
        if (endsWithPackageCount(raw, item.packageQty)) return `per ${raw}`;
        const { singular } = unitDisplayNoun(raw);
        return `per ${singular} of ${item.packageQty}`;
      }
      const { singular } = unitDisplayNoun(raw);
      return `per ${singular}`;
    }
    const { singular } = unitDisplayNoun(raw);
    return `per ${singular}`;
  }
  switch (item.pricingUnit) {
    case "per_package":
      return item.packageQty ? `per pack of ${item.packageQty}` : "per pack";
    case "per_page":
      return "per page";
    case "per_area":
      return `per ${squareUnitWord(item.measureUnit) || "square"}`;
    case "per_length":
      return `per ${unitWord(item.measureUnit, false) || "length"}`;
    case "whole_job":
      return "for the job";
    default:
      return "each";
  }
}

/**
 * "From ₱440.00 per pack of 100" — the starting price on a category row, at
 * GRIDGO's price. Takes the rate rather than reading it, so it stays pure.
 */
export function startingPriceLine(
  item: Pick<
    CatalogItem,
    "fromPriceMinor" | "clientFromPriceMinor" | "pricingUnit" | "packageQty" | "measureUnit"
  > & { unitName?: string | null },
  serviceFeeRateBps: number,
): string {
  return `From ${formatPhp(clientFromPriceMinorOf(item, serviceFeeRateBps) as number)} ${unitLine(item)}`;
}

/**
 * The starting price the client is shown. Reads the API's GRIDGO field when
 * present, otherwise applies the same markup as `clientAmountMinor`.
 */
export function clientStartingPriceLine(
  item: Pick<
    CatalogItem,
    "fromPriceMinor" | "clientFromPriceMinor" | "pricingUnit" | "packageQty" | "measureUnit"
  > & { unitName?: string | null },
  serviceFeeRateBps?: number | null,
): string {
  const price = clientFromPriceMinorOf(item, serviceFeeRateBps);
  return price == null ? "Price loading" : `From ${formatPhp(price)} ${unitLine(item)}`;
}

/**
 * How many actual printed things a quantity comes to.
 * Null for per-unit pricing, where the quantity already is the count.
 */
export function pieceCount(
  item: Pick<CatalogItem, "pricingUnit" | "packageQty">,
  quantity: number,
): number | null {
  if (item.pricingUnit !== "per_package" || !item.packageQty) return null;
  return item.packageQty * Math.max(1, Math.floor(quantity));
}

/** "3 packs · 300 pieces" — the line under a quantity stepper. */
export function quantityLine(
  item: Pick<CatalogItem, "pricingUnit" | "packageQty"> & { unitName?: string | null },
  quantity: number,
): string {
  const count = Math.max(1, Math.floor(quantity));
  if (isAddProductsListing(item)) {
    const { singular, plural } = unitDisplayNoun(
      item.unitName,
      item.pricingUnit === "per_package" ? item.packageQty : null,
    );
    const units = count === 1 ? `1 ${singular}` : `${count} ${plural}`;
    if (item.pricingUnit === "per_package") {
      const pieces = pieceCount(item, count);
      return pieces ? `${units} · ${pieces} pieces` : units;
    }
    return units;
  }
  if (item.pricingUnit !== "per_package") {
    return count === 1 ? "1 piece" : `${count} pieces`;
  }
  const pieces = pieceCount(item, count);
  const packs = count === 1 ? "1 pack" : `${count} packs`;
  return pieces ? `${packs} · ${pieces} pieces` : packs;
}

/**
 * The server's projected minimum order in pieces (`minimumOrderPieces`), or
 * null when absent or not a positive integer. Never invented locally.
 */
export function minimumOrderPiecesOf(
  item: { minimumOrderPieces?: number | null } | null | undefined,
): number | null {
  const pieces = item?.minimumOrderPieces;
  return typeof pieces === "number" && Number.isSafeInteger(pieces) && pieces > 0 ? pieces : null;
}

/** "min 100" when the server sent a minimum above 1 piece, else null. */
export function minimumTag(
  item: { minimumOrderPieces?: number | null } | null | undefined,
): string | null {
  const pieces = minimumOrderPiecesOf(item);
  return pieces != null && pieces > 1 ? `min ${pieces}` : null;
}

/**
 * Plain-words minimum note under the quantity stepper on an Add products
 * listing ("Minimum order: 200 pieces (2 packs)."). Null for legacy listings
 * or when no bulk minimum applies.
 */
export function minimumOrderNote(
  item:
    | (Pick<CatalogItem, "pricingUnit" | "packageQty" | "minimumOrderQuantity"> & {
        unitName?: string | null;
        minimumOrderPieces?: number | null;
      })
    | null
    | undefined,
): string | null {
  if (!item || !isAddProductsListing(item)) return null;
  const pieces = minimumOrderPiecesOf(item);
  if (pieces == null || pieces <= 1) return null;
  const { singular, plural } = unitDisplayNoun(
    item.unitName,
    item.pricingUnit === "per_package" ? item.packageQty : null,
  );
  if (item.pricingUnit === "per_package" && item.packageQty && item.minimumOrderQuantity) {
    const units =
      item.minimumOrderQuantity === 1
        ? `1 ${singular}`
        : `${item.minimumOrderQuantity} ${plural}`;
    return `Minimum order: ${pieces} pieces (${units}).`;
  }
  return `Minimum order: ${pieces} ${plural}.`;
}

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

/** An older GRIDGO's working day when it does not say: 8 AM to 6 PM. */
const DEFAULT_WORKDAY_MINUTES = 600;

/**
 * A listing's production time in whole working days (gridgo-supplier#122).
 *
 * `turnaroundDays` when GRIDGO sends it. An older GRIDGO sends only working
 * hours, which are converted the way its migration converts them — divided by
 * the shop's working day and rounded up, never below one day — and never
 * divided by 24, which would make a listing look three times quicker than the
 * date it is promised.
 */
export function productionDays(
  item: Pick<CatalogItem, "turnaroundHours"> &
    Partial<Pick<CatalogItem, "turnaroundDays" | "minimumTurnaroundDays" | "productionDayMinutes">> & {
      minimumTurnaroundHours?: number | null;
    },
): { min: number | null; max: number } | null {
  const dayMinutes = positive(item.productionDayMinutes) ?? DEFAULT_WORKDAY_MINUTES;
  const fromHours = (hours: number | null | undefined) => {
    const value = positive(hours);
    return value == null ? null : Math.max(1, Math.ceil((value * 60) / dayMinutes));
  };
  const days = (value: number | null | undefined) => {
    const whole = positive(value);
    return whole == null ? null : Math.max(1, Math.ceil(whole));
  };
  const max = days(item.turnaroundDays) ?? fromHours(item.turnaroundHours);
  if (max == null) return null;
  const min = days(item.minimumTurnaroundDays) ?? fromHours(item.minimumTurnaroundHours);
  return { min: min != null && min < max ? min : null, max };
}

function positive(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

/** "1 working day", "3 working days". */
export function workingDaysLabel(days: number): string {
  return days === 1 ? "1 working day" : `${days} working days`;
}

/**
 * Production time only — "Prints in 2 working days". It leaves out the queue
 * and closed days, so it is never the ready date; that is `readyByDate`.
 */
export function printTimeLine(item: Parameters<typeof productionDays>[0] | null | undefined): string | null {
  const window = item ? productionDays(item) : null;
  if (!window) return null;
  return window.min != null
    ? `Prints in ${window.min}–${window.max} working days`
    : `Prints in ${workingDaysLabel(window.max)}`;
}

type SummaryListingInput = Pick<CatalogItem, "pricingUnit" | "packageQty" | "measureUnit"> & {
  unitName?: string | null;
  minimumOrderPieces?: number | null;
  turnaroundDays?: number | null;
  minimumTurnaroundDays?: number | null;
  turnaroundMinutes?: number | null;
  turnaroundHours?: number | null;
  minimumTurnaroundHours?: number | null;
  productionDayMinutes?: number | null;
};

function compactUnitSummary(item: SummaryListingInput): string {
  if (isAddProductsListing(item) && item.pricingUnit === "per_package" && item.packageQty) {
    const code = normalizedUnitName(item.unitName).toLowerCase();
    if (code === "pack" || code === "box") return `per ${item.packageQty}`;
  }
  return unitLine(item);
}

function compactTimeSummary(item: SummaryListingInput): string | null {
  const dayMinutes = positive(item.productionDayMinutes) ?? DEFAULT_WORKDAY_MINUTES;
  const minutes =
    positive(item.turnaroundMinutes) ??
    (positive(item.turnaroundHours) != null ? (item.turnaroundHours as number) * 60 : null);
  if (item.turnaroundDays == null && minutes != null && minutes < dayMinutes) {
    return "same day";
  }
  const window = productionDays({
    turnaroundDays: item.turnaroundDays,
    minimumTurnaroundDays: item.minimumTurnaroundDays,
    turnaroundHours: item.turnaroundHours ?? null,
    minimumTurnaroundHours: item.minimumTurnaroundHours,
    productionDayMinutes: item.productionDayMinutes,
  });
  if (!window) return null;
  if (window.min != null) return `${window.min}–${window.max} days`;
  return window.max === 1 ? "next day" : `${window.max} days`;
}

/**
 * Combined summary line for an Add products listing: unit, minimum in pieces
 * and production time ("per 100 · min 100 · 2–3 days", "per set · same day").
 * Null for legacy listings without `unitName` so existing copy stays intact.
 */
export function listingSummaryLine(
  item: SummaryListingInput | null | undefined,
): string | null {
  if (!item || !isAddProductsListing(item)) return null;
  const parts = [compactUnitSummary(item), minimumTag(item), compactTimeSummary(item)].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length ? parts.join(" · ") : null;
}

// ---------------------------------------------------------------------------
// Artwork formats
// ---------------------------------------------------------------------------

/**
 * Formats this listing takes as an uploaded file. A basket line's compact
 * listing stub carries no formats, so a missing list reads as none rather
 * than throwing (the Artwork step waits for the full listing before drawing).
 */
export function fileFormats(item: CatalogItem): AcceptedFormat[] {
  return (item.acceptedFormats ?? []).filter(
    (format) => format.active !== false && format.inputKind === "file",
  );
}

/** Formats this listing takes as a link instead of a file. */
export function linkFormats(item: CatalogItem): AcceptedFormat[] {
  return (item.acceptedFormats ?? []).filter(
    (format) => format.active !== false && format.inputKind === "url",
  );
}

/**
 * MIME types for the file picker.
 *
 * Only this listing's formats, so a client cannot pick a PDF for a shop that
 * prints from images only and find out after the upload. A format with no MIME
 * type of its own (3MF, STL) contributes nothing here and is offered as a link
 * instead, which is what the platform registry says about it.
 */
export function pickerMimeTypes(item: CatalogItem): string[] {
  const types = new Set<string>();
  for (const format of fileFormats(item)) {
    for (const mime of format.mimeTypes) types.add(mime);
  }
  return [...types];
}

/** Lowercase extensions this listing accepts, for checking a picked file. */
export function acceptedExtensions(item: CatalogItem): string[] {
  return fileFormats(item).flatMap((format) =>
    format.extensions.map((extension) => extension.toLowerCase()),
  );
}

/** "JPEG, PDF or PNG" — the sheet's own words for what to send. */
export function formatSentence(formats: AcceptedFormat[]): string {
  const names = formats.map((format) => format.displayName);
  if (names.length === 0) return "";
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;
}

/**
 * Does the file the client picked match what this listing takes?
 *
 * Extension first, because it is what the client can see and fix. The picker's
 * MIME type is the fallback: iOS reports unreliable types, so a name that
 * matches is trusted over a type that does not.
 */
export function fileMatchesFormats(
  item: CatalogItem,
  fileName: string,
  mimeType?: string | null,
): boolean {
  const accepted = acceptedExtensions(item);
  if (accepted.length === 0) return false;
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (extension && accepted.includes(extension)) return true;
  const mime = mimeType?.toLowerCase() ?? "";
  return mime ? pickerMimeTypes(item).some((type) => type.toLowerCase() === mime) : false;
}

/** Word files are held to their own, smaller limit (gridgo-api#198). */
export function isWordFormat(format: AcceptedFormat): boolean {
  return format.code === "docx" || format.mimeTypes.includes(DOCX_CONTENT_TYPE);
}

/**
 * "PDF or Word document, up to 100 MB (Word documents up to 16 MB)" — what the
 * empty artwork card asks for, in this listing's terms and with its limits.
 */
export function uploadLimitLine(formats: AcceptedFormat[]): string {
  if (!formats.length) return "";
  const sentence = formatSentence(formats);
  if (!formats.some(isWordFormat)) return `${sentence}, up to ${ARTWORK_LIMIT_LABEL}`;
  if (formats.every(isWordFormat)) return `${sentence}, up to ${DOCX_MAX_MIB} MB`;
  return `${sentence}, up to ${ARTWORK_LIMIT_LABEL} (Word documents up to ${DOCX_MAX_MIB} MB)`;
}

// ---------------------------------------------------------------------------
// Spec bindings
// ---------------------------------------------------------------------------

/**
 * What the client chose for one governed field.
 *
 * A shop labels its own options ("A4", "Matte 150gsm") and binds them to the
 * platform's fields. The order carries the bound value, so Operations and the
 * supplier read the same words the client picked.
 */
export function boundValue(
  item: CatalogItem,
  selection: ListingSelection,
  fieldCode: string,
): string {
  for (const id of selectedOptionIds(item, selection)) {
    const found = findOption(item, id);
    const binding = found?.option.specBinding;
    if (binding?.fieldCode !== fieldCode) continue;
    return binding.value ?? binding.valueCode ?? found?.option.label ?? "";
  }
  return "";
}

/** Every answered step as label pairs, for a summary row or an order note. */
export function selectionSummary(
  item: CatalogItem,
  selection: ListingSelection,
): { groupId: string; groupName: string; label: string; priceModifierMinor: number }[] {
  return [...specGroups(item), ...addOnGroups(item)]
    .map((group) => {
      const option = selectedOption(group, selection);
      if (!option) return null;
      return {
        groupId: group.id,
        groupName: group.name,
        label: option.label,
        priceModifierMinor: option.priceModifierMinor,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
}

// ---------------------------------------------------------------------------
// Artwork against the chosen size
// ---------------------------------------------------------------------------

/**
 * Trim sizes GRIDGO knows the proportions of.
 *
 * Only used to warn, never to block: a client who means to print an A5 design
 * on A4 with a border is doing something deliberate, and a shop can trim. The
 * warning exists because the far more common case is someone sending a phone
 * screenshot for a flyer and finding out at delivery.
 */
const TRIM_RATIOS: Record<string, number> = {
  a3: 297 / 420,
  a4: 210 / 297,
  a5: 148 / 210,
  a6: 105 / 148,
  letter: 8.5 / 11,
  legal: 8.5 / 14,
  "2x3": 2 / 3,
  "3x2": 3 / 2,
  "2x6": 2 / 6,
  "4x6": 4 / 6,
};

/** The proportion of a size label, or null when GRIDGO cannot tell. */
export function trimRatio(size: string): number | null {
  const key = size.trim().toLowerCase().replace(/\s+/g, "");
  if (TRIM_RATIOS[key] != null) return TRIM_RATIOS[key];
  // "3ft x 5ft", "24 x 36 in" — same units both sides, so the units cancel.
  const pair = key.match(/^(\d+(?:\.\d+)?)(?:[a-z]*)[x×](\d+(?:\.\d+)?)/);
  if (!pair) return null;
  const width = Number(pair[1]);
  const height = Number(pair[2]);
  if (!width || !height) return null;
  return width / height;
}
