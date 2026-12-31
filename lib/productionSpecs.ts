import type { ExpressPrintSetting, Order, ProductionItem } from "@/lib/api";
import { quantityModeLabel } from "@/lib/colourPricing";
import { PAPER_OPTIONS } from "@/lib/express";
import { COLOUR_MODE_OPTIONS, documentInk } from "@/lib/expressPreview";
import { layoutLabel } from "@/lib/printLayout";

/** A multi-line regular order can arrive titled after only its first product.
 * Keep a custom job name and Express file group intact. */
export function orderDisplayTitle(order: Pick<Order, "title" | "productionItems" | "expressOrder">): string {
  const items = order.productionItems ?? [];
  if (order.expressOrder || items.length < 2 || items[0].itemName !== order.title) return order.title;
  const next = items[1].itemName?.trim();
  if (items.length === 2 && next && next !== order.title && next.length <= 35) {
    return `${order.title} + ${next}`;
  }
  return `${order.title} + ${items.length - 1} more`;
}

export type SpecValue = { label: string; value: string };
export function readableSpec(value: string): string {
  return value.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim();
}

// Some lines carry both a structured fallback and the customer's chosen
// option. Collapse only equivalent values in the same field, keeping conflicts.
function fieldKey(label: string, value: string): string {
  const group = label.toLowerCase().trim();
  const field = group === "paper" ? "material" : group === "paper size" ? "size" : group;
  const text = value.toLowerCase().trim();
  const comparable = field === "material" ? text.replace(/^(.+) (\d+gsm)$/, "$2 $1") : text;
  return `${field}:${comparable}`;
}

/** A prepared file and its source both identify a print, but an upload reused
 * with two settings does not identify either unambiguously. */
export function printForFile(settings: ExpressPrintSetting[] | undefined, fileId: string | null) {
  if (!fileId || !settings) return undefined;
  const matching = settings.filter((print) => print.fileId === fileId || print.sourceFileId === fileId);
  return matching.length === 1 ? matching[0] : undefined;
}

function settingValue(key: string, raw: string, print?: ExpressPrintSetting): string | null {
  if (key === "size") return PAPER_OPTIONS.find((entry) => entry.value === raw)?.label ?? null;
  if (!print) return null;
  if (key === "sides" && raw === "one") return "Single-sided";
  if (key === "sides" && raw === "two") return "Double-sided";
  if (key !== "colourMode") return null;
  const mode = COLOUR_MODE_OPTIONS.find((option) => option.value === print.colourMode)?.value;
  if (print.productType !== "plans" && mode) {
    return documentInk(mode, print.colourPages ?? "");
  }
  return raw === "bw" ? "B&W" : raw === "colour" ? "Colour" : null;
}

function cleanText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function positiveNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function dimensionUnitLabel(raw: unknown): string | null {
  const text = cleanText(raw);
  if (!text) return null;
  const lower = text.toLowerCase();
  if (lower === "foot" || lower === "ft") return "ft";
  if (lower === "metre" || lower === "meter" || lower === "m") return "m";
  return text;
}

function readablePlacement(raw: string): string {
  const readable = readableSpec(raw);
  return readable ? readable.charAt(0).toUpperCase() + readable.slice(1) : raw;
}

const PRODUCT_MODES = new Set(["each", "table", "pack", "area", "length", "unit", "job", "ask"]);
const wholeCount = (value: unknown, least = 1): value is number => Number.isSafeInteger(value) && Number(value) >= least;
const counted = (value: number, one: string, many: string) => `${value.toLocaleString("en-PH")} ${value === 1 ? one : many}`;

/**
 * What a confirmed shop product's count means, from its saved choice alone:
 * "2 packs of 50 (100 pieces)", "3 ream", "Whole job". `quantity` is the count
 * printed or approved beside it. Null when the choice does not settle the unit
 * or does not match that count, so the caller shows the bare number and never
 * a guessed "pcs". `packNamed` is for a name that already says "(pack of 50)".
 */
export function productCount(raw: unknown, quantity: unknown, packNamed = false): string | null {
  if (!isPlainRecord(raw) || !PRODUCT_MODES.has(String(raw.mode))) return null;
  const count = raw.quantity;
  if (!wholeCount(count) || count !== quantity) return null;
  if (raw.mode === "job") return count === 1 ? "Whole job" : null;
  if (raw.mode === "unit") {
    const unit = cleanText(raw.unit);
    // The shop wrote the unit itself, so it is shown as written.
    return unit ? `${count.toLocaleString("en-PH")} ${unit}` : null;
  }
  if (raw.mode !== "pack") return counted(count, "piece", "pieces");
  const pack = raw.packQty;
  if (!wholeCount(pack, 2) || !Number.isSafeInteger(count * pack)) return null;
  const size = packNamed ? "" : ` of ${pack.toLocaleString("en-PH")}`;
  return `${counted(count, "pack", "packs")}${size} (${counted(count * pack, "piece", "pieces")})`;
}

/** The count beside a receipt line's own description, which stays as issued. */
export function receiptProductCount(description: string, raw: unknown, quantity: number): string | null {
  const named = isPlainRecord(raw) && description.endsWith(` (pack of ${String(raw.packQty)})`);
  return productCount(raw, quantity, named);
}

/** "3 × 2 ft" or "5 m" for a product ordered by its measurements. */
function productMeasure(raw: unknown): string | null {
  if (!isPlainRecord(raw)) return null;
  const unit = dimensionUnitLabel(raw.unit);
  const sides = [raw.widthMilli, raw.heightMilli].map(positiveNumber);
  const milli = sides.every((side) => side != null) ? sides : [positiveNumber(raw.lengthMilli)];
  if (!unit || milli.some((side) => side == null)) return null;
  return `${milli.map((side) => Number((side! / 1000).toFixed(3))).join(" × ")} ${unit}`;
}

/**
 * The count and size line of an order of confirmed shop products. Null for
 * every other order, which keeps its own wording.
 */
export function productOrderCount(order: Partial<Pick<Order, "productionItems">>): { count: string; measure: string | null } | null {
  const items = order.productionItems ?? [];
  if (!items.some((item) => isPlainRecord(item.productSelection))) return null;
  if (items.length > 1) return { count: `${items.length} items`, measure: null };
  const [{ productSelection, quantity }] = items;
  return { count: productCount(productSelection, quantity) ?? `Quantity ${quantity}`, measure: productMeasure(productSelection) };
}

type ProductChoice = Pick<ProductionItem, "productSelection"> &
  Partial<Pick<ProductionItem, "agreedTerms" | "structuredSpec" | "measurement">>;

/** Everything the client chose besides the product and its count. Empty for an ordinary line. */
export function productChoiceRows(item: ProductChoice): SpecValue[] {
  const raw = item.productSelection;
  if (!isPlainRecord(raw)) return [];
  const rows: SpecValue[] = [];
  const seen = new Set<string>();
  const pushUnique = (label: string, value: string) => {
    const key = fieldKey(label, value);
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ label, value });
  };
  const mode = cleanText(raw.mode)?.toLowerCase() ?? null;
  const dimUnit = dimensionUnitLabel(raw.unit) ?? dimensionUnitLabel(item.measurement?.unit);
  for (const [key, label] of [["widthMilli", "Width"], ["heightMilli", "Height"], ["lengthMilli", "Length"]] as const) {
    const milli = positiveNumber(raw[key]);
    if (milli != null) {
      const measured = Number((milli / 1000).toFixed(3));
      rows.push({ label, value: dimUnit ? `${measured} ${dimUnit}` : `${measured} (unit not recorded)` });
    }
  }

  const size = cleanText(raw.size);
  if (size) pushUnique("Size", size);
  const material = cleanText(raw.material);
  if (material) pushUnique("Material", material);

  if (Array.isArray(raw.choices)) {
    for (const entry of raw.choices) {
      if (!isPlainRecord(entry)) continue;
      const value = cleanText(entry.name);
      if (!value) continue;
      const label = cleanText(entry.group) ?? "Selected option";
      pushUnique(label, value);
    }
  }

  if (raw.rush === true) rows.push({ label: "Rush", value: "Yes" });

  const terms = isPlainRecord(item.agreedTerms) ? item.agreedTerms : null;
  const use = terms ? cleanText(terms.use) : null;
  const placement = terms ? cleanText(terms.placement) : null;
  const recommended = terms ? cleanText(terms.recommendedOptions) : null;
  if (mode === "ask" || use || placement || recommended) {
    const writtenSize = isPlainRecord(item.structuredSpec) ? cleanText(item.structuredSpec.size) : null;
    if (writtenSize && !seen.has(fieldKey("Size", writtenSize))) {
      pushUnique("Requested size", writtenSize);
    }
  }
  if (use) pushUnique("Use", use);
  if (placement) pushUnique("Placement", readablePlacement(placement));
  if (recommended) pushUnique("Recommended options", recommended);
  return rows;
}

/** Production values only. Money and evidence never become specification rows. */
export function productionSpecRows(
  item: ProductionItem,
  describeValue: (value: string) => string = readableSpec,
  print?: ExpressPrintSetting,
): SpecValue[] {
  const pack = item.pricingUnit === "per_package" && item.packageQty != null && item.packageQty > 0;
  const quantity = pack ? `${item.quantity} ${item.quantity === 1 ? "pack" : "packs"} of ${item.packageQty}` : String(item.quantity);
  const rows: SpecValue[] = [{ label: "Quantity", value: quantity }];
  // Copies or sets (gridgo-api docs/COLOUR_PRICING_API.md): how the sheets are collated.
  const mode = quantityModeLabel(item.quantityMode);
  if (mode) rows.push({ label: "Copies", value: mode });
  if (mode && item.totalSheets != null) rows.push({ label: "Sheets", value: String(item.totalSheets) });
  if (item.pricingUnit && !pack) rows.push({ label: "Unit", value: readableSpec(item.pricingUnit) });
  if (item.packageQty && !pack) rows.push({ label: "Pack size", value: String(item.packageQty) });
  if (item.documentPages) {
    rows.push({ label: "File pages", value: String(item.documentPages.total) });
    rows.push({ label: "Pages to print", value: item.documentPages.range ?? "All pages" });
    rows.push({ label: "Pages per copy", value: String(item.documentPages.printed) });
  }
  const measurement = item.measurement;
  if (measurement) {
    if (measurement.pages != null && !item.documentPages) rows.push({ label: "Pages", value: String(measurement.pages) });
    for (const [key, label] of [["widthMilli", "Width"], ["heightMilli", "Height"], ["lengthMilli", "Length"]] as const) {
      const value = measurement[key];
      if (value != null) rows.push({ label, value: `${value / 1000}${measurement.unit ? ` ${measurement.unit}` : " (unit not recorded)"}` });
    }
  }
  const chosen = (item.options ?? []).filter((option) => option.label?.trim());
  const choices = new Set(chosen.map((option) => fieldKey(option.groupName || "Selected option", option.label)));
  for (const [key, value] of Object.entries(item.structuredSpec ?? {})) {
    if (/price|cost|amount|payment|commission|settlement|receipt|file|token|secret/i.test(key)) continue;
    if (typeof value === "string" && !value.trim()) continue;
    const text = typeof value === "string"
      ? settingValue(key, value, print) ?? describeValue(value)
      : typeof value === "number" ? String(value) : typeof value === "boolean" ? (value ? "Yes" : "No") : null;
    const label = readableSpec(key);
    if (!text || choices.has(fieldKey(label, text))) continue;
    rows.push({ label: label.charAt(0).toUpperCase() + label.slice(1), value: text });
  }
  for (const option of chosen) {
    rows.push({ label: option.groupName || "Selected option", value: option.label });
  }
  // How the file sits on the paper, as agreed at checkout (gridgo-client#245).
  if (item.printLayout) rows.push({ label: "Layout", value: layoutLabel(item.printLayout) });
  return rows;
}

export function orderProductionItems(order: Pick<Order, "id" | "title" | "quantity" | "size" | "material" | "finish" | "productionItems">): ProductionItem[] {
  if (order.productionItems?.length) return order.productionItems;
  return [{ id: order.id, itemName: order.title, quantity: order.quantity, pricingUnit: null, packageQty: null, measurement: null,
    structuredSpec: { size: order.size, material: order.material, finish: order.finish }, options: [], artworkFileId: null, mockupFileId: null }];
}
