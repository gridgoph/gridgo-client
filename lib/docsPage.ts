/**
 * The Docs page (issue report 32D616D3, gridgo-client#485): Home’s Docs shortcut
 * opens every document product, with Express Documents pinned on top.
 *
 * Everything on a row comes from the live catalogue: a product is drawn only
 * when at least one shop lists it, with that many shops, GRIDGO's cheapest
 * "from" price and the fastest listing's production time. A product nobody
 * lists is left off rather than drawn empty. The bolt belongs to Express only.
 */

import type { CatalogItem, ExpressShop, ShopBoard } from "@/lib/api";
import { productionDays, unitLine, workingDaysLabel } from "@/lib/listing";
import { canonicalCategoryCode, type ProductCategory } from "@/lib/productCategories";
import { fromPriceKey, listingsFor } from "@/lib/shopBoards";

/** The Docs family, and the subcategory Express prints. */
export const DOCS_CATEGORY_CODE = "document_publication";
export const EXPRESS_SUBCATEGORY_CODE = "document_printing";

/**
 * Where any category opens: Docs always opens the Docs page (Express pinned on
 * top, sibling document products below); every other category opens its family
 * sample wall. Shared by Home and "What are you printing?" so both routes open
 * the same view for Documents.
 */
export function categoryHref(categoryCode: string): "/docs" | `/request/${string}` {
  return canonicalCategoryCode(categoryCode) === DOCS_CATEGORY_CODE ? "/docs" : `/request/${categoryCode}`;
}

/** Only Home’s category shortcuts opt in. Search, featured cards and the picker keep their routes. */
export function homeCategoryHref(category: string, enabled: boolean) {
  return enabled ? { pathname: "/services" as const, params: { category } } : categoryHref(category);
}

/** The stack header carries the screen's name ("Docs", `app/_layout.tsx`); this is the line under it. */
export const DOCS_LINE = "Everything for documents. The bolt means ready in minutes.";

/** The pinned Express row's fixed words. */
export const EXPRESS_DOCS = {
  name: "Documents",
  line: "A4, Short, Long · B&W or colour",
} as const;

export type DocsGlyph = "document" | "booklet" | "hardbound" | "certificate" | "photo" | "layers" | "id";

/**
 * The report's own rows, in its order and in its words, keyed by the
 * catalogue product that prints each. `unit` replaces "each" on a listing
 * priced per item. Photo paper prints and Lamination are not products in the
 * catalogue yet, so they have no key here.
 */
const NAMED_PRODUCTS: readonly { code: string; name: string; line: string; unit: string; glyph: DocsGlyph }[] = [
  { code: "booklets", name: "Booklets & soft binding", line: "Readings, modules, manuals", unit: "per book", glyph: "booklet" },
  { code: "binding_hardbound", name: "Thesis hardbound", line: "Gold print on the cover", unit: "per book", glyph: "hardbound" },
  { code: "certificates_diplomas", name: "Certificates", line: "Specialty paper, A4", unit: "per sheet", glyph: "certificate" },
];

const OTHER_GLYPHS: Record<string, DocsGlyph> = { id_photos: "id", risograph: "layers" };

export type DocsRow = {
  code: string;
  name: string;
  line: string;
  glyph: DocsGlyph;
  /** The cheapest listing: its GRIDGO price is the row's "from". */
  listing: CatalogItem;
  unit: string;
  shopCount: number;
  /** "1 working day": production time, never a ready date. */
  timeLine: string | null;
};

/** "1 shop", "5 shops". */
export function shopsLabel(count: number): string {
  return count === 1 ? "1 shop" : `${count} shops`;
}

/**
 * The fastest listing's production time, in the catalogue's working days:
 * "3 working days". Short, so the row's meta line ("3 working days · 1 shop")
 * stays on one line (UX review C-10).
 */
export function fastestPrintTime(listings: readonly CatalogItem[]): string | null {
  let best: { min: number | null; max: number } | null = null;
  for (const item of listings) {
    const window = productionDays(item);
    if (window && (!best || window.max < best.max)) best = window;
  }
  if (!best) return null;
  return best.min != null ? `${best.min}–${best.max} working days` : workingDaysLabel(best.max);
}

function rowFor(
  boards: readonly ShopBoard[],
  code: string,
  look: { name: string; line: string; glyph: DocsGlyph; unit?: string },
): DocsRow | null {
  const perShop = boards.map((board) => listingsFor(board, code)).filter((items) => items.length > 0);
  if (perShop.length === 0) return null;
  const listings = perShop.flat().sort((left, right) => fromPriceKey(left) - fromPriceKey(right));
  const listing = listings[0];
  return {
    code,
    name: look.name,
    line: look.line,
    glyph: look.glyph,
    listing,
    unit: !listing.unitName?.trim() && look.unit && listing.pricingUnit === "per_unit" ? look.unit : unitLine(listing),
    shopCount: perShop.length,
    timeLine: fastestPrintTime(listings),
  };
}

/**
 * The rows under Express: the report's named products in its order, then
 * every other document product the catalogue has, in its order. Express's own
 * product is the pinned row, so it is not repeated.
 */
export function docsRows(category: ProductCategory | null, boards: readonly ShopBoard[]): DocsRow[] {
  const rows: DocsRow[] = [];
  const named = new Set<string>();
  for (const product of NAMED_PRODUCTS) {
    named.add(product.code);
    const row = rowFor(boards, product.code, product);
    if (row) rows.push(row);
  }
  for (const subcategory of category?.subcategories ?? []) {
    if (subcategory.code === EXPRESS_SUBCATEGORY_CODE || named.has(subcategory.code)) continue;
    const row = rowFor(boards, subcategory.code, {
      name: subcategory.name,
      line: subcategory.examples,
      glyph: OTHER_GLYPHS[subcategory.code] ?? "document",
    });
    if (row) rows.push(row);
  }
  return rows;
}

export type ExpressDocsSummary = {
  /** Open printers near the client that take Express; null before GRIDGO knows where they are. */
  shopCount: number | null;
  /** "~10 min", from the soonest printer's own ready time. */
  readyIn: string | null;
  /** GRIDGO's cheapest Express page, or null when no board carries one. */
  listing: CatalogItem | null;
};

/** "~10 min", "~2 h": how far the soonest ready time is from now. */
export function readyInLabel(readyAt: readonly (string | null)[], now: number): string | null {
  const times = readyAt
    .map((value) => (value ? Date.parse(value) : Number.NaN))
    .filter((value) => Number.isFinite(value));
  if (times.length === 0) return null;
  const minutes = Math.max(1, Math.ceil((Math.min(...times) - now) / 60_000));
  return minutes < 60 ? `~${minutes} min` : `~${Math.round(minutes / 60)} h`;
}

/**
 * The pinned row's facts. Shops come from `GET /express/shops` (open printers
 * only; a card that says it cannot be chosen is not counted), the price from
 * the Express listings those shops carry on their boards.
 */
export function expressDocsSummary(
  shops: readonly ExpressShop[] | null,
  boards: readonly ShopBoard[],
  now: number,
): ExpressDocsSummary {
  const open = shops?.filter((shop) => shop.selectable !== false && shop.isOpenNow !== false) ?? null;
  const ids = new Set((shops ?? []).flatMap((shop) => shop.catalogItemIds));
  const express = boards.flatMap((board) => listingsFor(board, EXPRESS_SUBCATEGORY_CODE));
  const carried = express.filter((item) => ids.has(item.id));
  const listing = [...(carried.length ? carried : express)].sort((left, right) => fromPriceKey(left) - fromPriceKey(right))[0] ?? null;
  return {
    shopCount: open ? open.length : null,
    readyIn: open ? readyInLabel(open.map((shop) => shop.readyAt), now) : null,
    listing,
  };
}

/** A row's one-line meta: "3 working days · 1 shop". */
export function docsRowMeta(row: Pick<DocsRow, "timeLine" | "shopCount">): string {
  return [row.timeLine, shopsLabel(row.shopCount)].filter(Boolean).join(" · ");
}

/** The pinned row's green line: "Ready in ~10 min · 14 shops near you". */
export function expressReadyLine(summary: ExpressDocsSummary): string | null {
  if (summary.shopCount == null) return null;
  if (summary.shopCount === 0) return "No shops open near you right now";
  const shops = `${shopsLabel(summary.shopCount)} near you`;
  return summary.readyIn ? `Ready in ${summary.readyIn} · ${shops}` : shops;
}
