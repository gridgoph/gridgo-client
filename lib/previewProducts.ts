import { ApiError, request, type AcceptedFormat, type Cart, type CartLineRecord, type CatalogPhoto, type QuoteProductionTime, type QuoteRequest, type RequestFulfilment } from "@/lib/api";
import type { QuoteBrief } from "@/lib/quoteRequests";

type Rate = { clientPriceMinor: number };
type Pricing =
  | { mode: "each"; tiers: (Rate & { minQty: number })[] }
  | { mode: "table"; cells: (Rate & { id: string; size: string; material: string })[] }
  | ({ mode: "pack"; packQty: number } & Rate)
  | ({ mode: "unit"; unit: string } & Rate)
  | ({ mode: "job" } & Rate)
  | ({ mode: "area"; printerMaxWidthFeet: number; minWidthMilli: number; minHeightMilli: number } & Rate)
  | ({ mode: "length"; unit: "metre" | "foot"; minLengthMilli: number } & Rate)
  | { mode: "ask"; printerMaxWidthFeet?: number };

export type ProductGroup = {
  name: string;
  kind: "spec" | "addon";
  options: { id: string; name: string; clientExtraMinor: number }[];
};

export type Product = {
  categoryCode: string;
  subcategoryCode: string;
  custom: boolean;
  id: string;
  version: number;
  supplierId: string;
  name: string;
  description: string;
  prep?: string;
  formatCodes: string[];
  photos: (Partial<CatalogPhoto> & { fileId: string })[];
  pricing: Pricing;
  groups: ProductGroup[];
  rush?: { productionTime: QuoteProductionTime; clientFeeMinor: number };
  productionTime: QuoteProductionTime;
  clientFromPriceMinor: number | null;
};

export type ProductSnapshot = {
  productId: string;
  version: number;
  name: string;
  mode: Pricing["mode"];
  quantity: number;
  choices: { id: string; group: string; name: string }[];
  cellId?: string;
  size?: string;
  material?: string;
  unit?: string;
  packQty?: number;
  widthMilli?: number;
  heightMilli?: number;
  lengthMilli?: number;
  rush?: boolean;
};

export function productLine(line: CartLineRecord | null | undefined) {
  const saved = line?.structuredSpec?.productSelection as ProductSnapshot | undefined;
  return saved?.productId && Array.isArray(saved.choices) ? saved : null;
}

/** The quote a locked Ask line was accepted from. Null for a priced product and any other line. */
export function askQuoteId(line: CartLineRecord | null | undefined) {
  const id = line?.structuredSpec?.quoteRequestId;
  return productLine(line)?.mode === "ask" && typeof id === "string" && id.trim() ? id : null;
}

export function productSummary(p: ProductSnapshot) {
  return [
    p.mode === "job" ? "Whole job" : [p.quantity, p.packQty ? "× pack of " + p.packQty : p.mode === "unit" ? p.unit : null].filter(Boolean).join(" "),
    p.size, p.material,
    p.widthMilli && p.heightMilli && `${p.widthMilli / 1000} × ${p.heightMilli / 1000} ft`,
    p.lengthMilli && `${p.lengthMilli / 1000} ${p.unit === "metre" ? "m" : "ft"}`,
    ...p.choices.map(o => o.name), p.rush && "Rush",
  ].filter(Boolean).join(" · ");
}

export function rateUnit(p: Pricing) {
  switch (p.mode) {
    case "pack": return `pack of ${p.packQty}`;
    case "unit": case "length": return p.unit;
    case "area": return "sq ft";
    case "job": return "job";
    default: return "piece";
  }
}

export function firstChoices({ pricing: p, groups }: Product) {
  return {
    quantity: String(p.mode === "each" ? p.tiers[0].minQty : 1),
    width: p.mode === "area" ? String(p.minWidthMilli / 1000) : "",
    height: p.mode === "area" ? String(p.minHeightMilli / 1000) : "",
    length: p.mode === "length" ? String(p.minLengthMilli / 1000) : "",
    cellId: p.mode === "table" ? p.cells[0].id : "",
    optionIds: groups.flatMap(g => g.kind === "spec" ? g.options.filter(o => !o.clientExtraMinor).slice(0, 1).map(o => o.id) : []),
    rush: false,
  };
}

export type Choices = ReturnType<typeof firstChoices>;

export function choose(ids: string[], group: ProductGroup, id: string) {
  if (group.kind === "spec") return [...ids.filter(key => !group.options.some(o => o.id === key)), id];
  return ids.includes(id) ? ids.filter(key => key !== id) : [...ids, id];
}

function milli(value: string, max = 9999999) {
  if (!/^(?:\d+|\d*\.\d{1,3})$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const n = Number(whole) * 1000 + Number(fraction.padEnd(3, "0"));
  return n > 0 && n <= max ? n : null;
}

export type Selection = {
  expectedVersion: number;
  quantity: number;
  optionIds: string[];
  rush: boolean;
  cellId?: string;
  widthMilli?: number;
  heightMilli?: number;
  lengthMilli?: number;
};

export function selectionFor({ pricing: p, groups, version, rush }: Product, draft: Choices): Selection | string {
  const quantity = Number(draft.quantity);
  const minimum = p.mode === "each" ? p.tiers[0].minQty : 1;
  if (!/^\d+$/.test(draft.quantity) || quantity < minimum || quantity > 100000) return `Enter a whole quantity from ${minimum} to 100,000.`;
  if (p.mode === "job" && quantity !== 1) return "Choose one whole job.";
  if (draft.rush && !rush) return "Rush is unavailable.";
  const ids = new Set(draft.optionIds);
  for (const g of groups) {
    const selected = g.options.filter(o => ids.delete(o.id));
    if (g.kind === "spec" && selected.length !== 1) return `Choose one option for ${g.name}.`;
  }
  if (ids.size) return "Review the available options.";
  const result: Selection = { expectedVersion: version, quantity, optionIds: draft.optionIds, rush: draft.rush };
  if (p.mode === "table") {
    if (!p.cells.some(c => c.id === draft.cellId)) return "Choose a size and material.";
    result.cellId = draft.cellId;
  } else if (p.mode === "area") {
    const width = milli(draft.width, p.printerMaxWidthFeet * 1000);
    const height = milli(draft.height);
    if (!width) return `Enter a width from 0.001 to ${p.printerMaxWidthFeet} ft, up to 3 decimal places.`;
    if (!height) return "Enter a height from 0.001 to 9999.999 ft, up to 3 decimal places.";
    result.widthMilli = width;
    result.heightMilli = height;
  } else if (p.mode === "length") {
    const length = milli(draft.length);
    if (!length) return "Enter a length from 0.001 to 9999.999, up to 3 decimal places.";
    result.lengthMilli = length;
  }
  return result;
}

/** The client's choice in the words and shape GRIDGO saves it in. */
export function snapshotOf({ id, name, pricing: p, groups }: Product, chosen: Selection): ProductSnapshot {
  const cell = p.mode === "table" ? p.cells.find(c => c.id === chosen.cellId) : undefined;
  return {
    productId: id, version: chosen.expectedVersion, name, mode: p.mode, quantity: chosen.quantity,
    choices: groups.flatMap(g => g.options.filter(o => chosen.optionIds.includes(o.id)).map(o => ({ id: o.id, group: g.name, name: o.name }))),
    ...(cell && { cellId: cell.id, size: cell.size, material: cell.material }),
    // Area prices are per square foot and measured in thousandths of a foot, so GRIDGO always saves this unit.
    ...(p.mode === "area" && { unit: "foot" }),
    ...("unit" in p && { unit: p.unit }), ...(p.mode === "pack" && { packQty: p.packQty }),
    ...(chosen.widthMilli && { widthMilli: chosen.widthMilli }), ...(chosen.heightMilli && { heightMilli: chosen.heightMilli }),
    ...(chosen.lengthMilli && { lengthMilli: chosen.lengthMilli }), ...(chosen.rush && { rush: true }),
  };
}

/** The choice behind a saved product line, ready to be sent again exactly. */
export function selectionOf(saved: ProductSnapshot): Selection {
  return {
    expectedVersion: saved.version, quantity: saved.quantity, optionIds: saved.choices.map(o => o.id), rush: saved.rush === true,
    ...(saved.cellId && { cellId: saved.cellId }),
    ...(saved.widthMilli && { widthMilli: saved.widthMilli }), ...(saved.heightMilli && { heightMilli: saved.heightMilli }),
    ...(saved.lengthMilli && { lengthMilli: saved.lengthMilli }),
  };
}

/** The file types a product takes. Its own approval names them, whatever the category service accepts. */
export async function productFileFormats(item: Pick<Product, "formatCodes">) {
  const { formats } = await request<{ formats: (AcceptedFormat & { uploadable?: boolean })[] }>("/accepted-file-formats");
  return formats.filter(f => f.active && f.uploadable !== false && f.inputKind === "file" && f.mimeTypes.length && item.formatCodes.includes(f.code));
}

type ProductQuote = { productionTime: QuoteProductionTime } & (
  | { status: "priced"; clientItemSubtotalMinor: number }
  | { status: "ask"; clientItemSubtotalMinor: null; clientExtrasMinor: number }
);

const path = (id: string) => "/preview/products/" + encodeURIComponent(id);

/** Without these a product can be neither named nor ordered. The list and the product page share one shape. */
function usable(item: Product) {
  return !!item.categoryCode?.trim() && !!item.subcategoryCode?.trim() &&
    typeof item.custom === "boolean" && Number.isSafeInteger(item.version) && item.version >= 1 &&
    !!item.pricing && (item.pricing.mode !== "pack" ||
      (Number.isSafeInteger(item.pricing.packQty) && item.pricing.packQty >= 2 && item.pricing.packQty <= 10000));
}

export async function shopProducts(supplierId: string) {
  const { items } = await request<{ items: Product[] }>("/preview/products?supplierId=" + encodeURIComponent(supplierId), {}, { fresh: true });
  return items.filter(item => item.supplierId === supplierId && usable(item));
}

export async function readProduct(id: string) {
  const { item } = await request<{ item: Product }>(path(id), {}, { fresh: true });
  if (item.id !== id || !usable(item)) throw new Error("Unexpected product");
  return item;
}

// A cart read verifies access to the shop, but a paused or replaced product
// can still have a draft. Check the live listing before using its stored price.
export async function productCartAvailable(cart: Cart) {
  const line = cart.lines[0];
  if (cart.state !== "draft" || cart.lines.length !== 1 || !line.listing || line.unavailable) return false;
  const selection = productLine(line);
  if (!selection) return false;
  try {
    const item = await readProduct(selection.productId);
    return item.version === selection.version;
  } catch (error) {
    if (unavailable(error) || (error instanceof ApiError && error.message === "product_stale")) return false;
    throw error;
  }
}

function post<T>(id: string, action: string, body: object) {
  return request<T>(path(id) + "/" + action, { method: "POST", body: JSON.stringify(body) });
}

export async function priceProduct(item: Product, selection: Selection) {
  const { quote } = await post<{ quote: ProductQuote }>(item.id, "quote", selection);
  const valid = item.pricing.mode === "ask"
    ? quote.status === "ask" && quote.clientItemSubtotalMinor === null && Number.isSafeInteger(quote.clientExtrasMinor) && quote.clientExtrasMinor >= 0
    : quote.status === "priced" && Number.isSafeInteger(quote.clientItemSubtotalMinor) && quote.clientItemSubtotalMinor > 0;
  if (!valid) throw new Error("Unexpected price");
  return quote;
}

function destination(choice: RequestFulfilment) {
  return choice.fulfillmentMode === "pickup" ? { fulfillmentMode: "pickup" } : choice;
}

export function productCart(id: string, selection: Selection, choice: RequestFulfilment, expectedClientItemSubtotalMinor: number) {
  return post<{ cart: Cart }>(id, "cart", { ...selection, ...destination(choice), expectedClientItemSubtotalMinor });
}

export function productBrief(selection: Selection, choice: RequestFulfilment, brief: Omit<QuoteBrief, "productType">) {
  return JSON.stringify({ ...brief, ...selection, ...destination(choice) });
}

export function askProduct(id: string, attempt: { body: string; key: string }) {
  return request<{ quoteRequest: QuoteRequest }>(path(id) + "/request", {
    method: "POST", body: attempt.body, headers: { "Idempotency-Key": attempt.key },
  });
}

export function unavailable(error: unknown) {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}
