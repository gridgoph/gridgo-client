import * as api from "@/lib/api";
import { canonicalCategoryCode } from "@/lib/productCategories";

export type CategoryBoards = {
  categoryCode: string;
  shops: api.ShopSummary[];
  nextCursor: string | null;
  boards: api.ShopBoard[];
  /**
   * Boards listed but not read, counted rather than dropped. Each is "Board N"
   * by its place in the listing — never a shop's name, which client reads stop
   * carrying (gridgo-api#132).
   */
  unreadable: string[];
};

type Entry = { at: number; value: Promise<CategoryBoards> };

const cache = new Map<string, Entry>();

/** Long enough to cross two screens, short enough to notice a taken-down listing. */
export const BOARDS_TTL_MS = 60_000;

/** Docs and the match explanation read up to the original twenty boards. */
export const MAX_BOARDS = 20;

async function readPage(categoryCode: string, cursor: string | null, embedded: boolean): Promise<CategoryBoards> {
  const page = await api.catalogBoardPage(categoryCode, cursor, embedded);
  const shops = embedded ? page.shops : page.shops.slice(0, MAX_BOARDS);
  const results = await Promise.all(shops.map(async (shop) => {
    if (Array.isArray(shop.services)) return { ...shop, services: shop.services };
    // Summary pages, including those from older servers, need individual boards.
    return api.getCatalogShop(shop.supplierId).catch(() => null);
  }));
  const boards: api.ShopBoard[] = [];
  const unreadable: string[] = [];
  results.forEach((board, index) => {
    if (board) boards.push(board);
    else unreadable.push(`Board ${index + 1}`);
  });
  return { categoryCode, shops, boards, unreadable, nextCursor: page.nextCursor ?? null };
}

function loadPage(category: string, cursor: string | null, force: boolean, embedded: boolean) {
  const key = JSON.stringify([category, cursor, embedded]);
  const held = cache.get(key);
  if (!force && held && Date.now() - held.at < BOARDS_TTL_MS) return held.value;
  const value = readPage(category, cursor, embedded);
  cache.set(key, { at: Date.now(), value });
  const evict = () => {
    if (cache.get(key)?.value === value) cache.delete(key);
  };
  void value.then((page) => {
    if (page.unreadable.length) evict();
  }, evict);
  return value;
}

export async function loadCategoryBoards(
  categoryCode: string,
  { force = false, pages }: { force?: boolean; pages?: number } = {},
): Promise<CategoryBoards> {
  const category = canonicalCategoryCode(categoryCode) || categoryCode;
  // Docs and the match fallback need a wider sample. One summary page, then
  // parallel detail reads, keeps their critical path independent of shop count.
  if (pages === undefined) return loadPage(category, null, force, false);
  const result: CategoryBoards = { categoryCode, shops: [], boards: [], unreadable: [], nextCursor: null };
  const visited = new Set<string | null>();
  do {
    visited.add(result.nextCursor);
    const page = await loadPage(category, result.nextCursor, force, true);
    result.shops.push(...page.shops);
    result.boards.push(...page.boards);
    result.unreadable.push(...page.unreadable);
    result.nextCursor = visited.has(page.nextCursor) ? null : page.nextCursor;
  } while (result.nextCursor && visited.size < pages);
  return result;
}

/** Drop everything held, e.g. after signing out. */
export function clearBoardCache(): void {
  cache.clear();
}

/** Subcategory codes at least one shop in this category lists today. */
export function orderableSubcategories(boards: api.ShopBoard[]): Set<string> {
  const codes = new Set<string>();
  for (const board of boards) {
    for (const service of board.services) {
      for (const item of service.items) codes.add(item.subcategoryCode);
    }
  }
  return codes;
}

/**
 * Every listing on one board for one subcategory, cheapest first.
 * A shop with none cannot print it and is not a candidate at all.
 */
export function listingsFor(
  board: api.ShopBoard,
  subcategoryCode: string,
): api.CatalogItem[] {
  return board.services
    .flatMap((service) => service.items)
    .filter((item) => item.subcategoryCode === subcategoryCode)
    .sort((left, right) => fromPriceKey(left) - fromPriceKey(right));
}

/**
 * What "cheapest" is measured on: GRIDGO's starting price where the listing
 * carries it, else the shop's. One markup for every listing, so the order is
 * the same either way — but a client surface sorts on the figure it draws.
 */
export function fromPriceKey(
  item: Pick<api.CatalogItem, "fromPriceMinor" | "clientFromPriceMinor">,
): number {
  return Number.isSafeInteger(item.clientFromPriceMinor)
    ? (item.clientFromPriceMinor as number)
    : item.fromPriceMinor;
}

/**
 * The listing a category tile quotes: cheapest first, which is the "From"
 * price. Same listing as the photo — a cheaper listing with no sample is still
 * the honest starting price, and the frame says so when it is empty.
 */
export function pickListingFor(
  boards: api.ShopBoard[],
  subcategoryCode: string,
): api.CatalogItem | null {
  const items = boards.flatMap((board) => listingsFor(board, subcategoryCode));
  return items.sort((a, b) => fromPriceKey(a) - fromPriceKey(b))[0] ?? null;
}

/** How many shops list one subcategory, for the "see next shop" count. */
export function shopsListing(boards: api.ShopBoard[], subcategoryCode: string): number {
  return boards.filter((board) =>
    board.services.some((service) =>
      service.items.some((item) => item.subcategoryCode === subcategoryCode),
    ),
  ).length;
}
