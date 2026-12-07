import type { PrinterPin } from "@/lib/printerMap";

/**
 * Shops as the Express map pins them, for the pin-grouping tests and
 * screenshots: three in one building, two in another, a pair on the same
 * street, and a few on their own. Test names only; the coordinates are
 * public campus spots in Davao.
 */
export const UM_MATINA = { lat: 7.06555, lng: 125.59595 };
export const UM_BOLTON = { lat: 7.07131, lng: 125.61284 };

export function pin(id: string, at: { lat: number; lng: number }, overrides: Partial<PrinterPin> = {}): PrinterPin {
  return {
    id,
    kind: "shop",
    lat: at.lat,
    lng: at.lng,
    label: "₱20",
    priceMinor: 2000,
    open: true,
    verified: false,
    selected: false,
    area: null,
    title: `${id}, ₱20`,
    ...overrides,
  };
}

function priced(id: string, at: { lat: number; lng: number }, minor: number, overrides: Partial<PrinterPin> = {}): PrinterPin {
  const label = minor % 100 === 0 ? `₱${minor / 100}` : `₱${(minor / 100).toFixed(2)}`;
  return pin(id, at, { label, priceMinor: minor, title: `${id}, ${label}`, ...overrides });
}

/** Three shops in one building (UM Matina): no zoom ever separates them. */
export const MATINA_SHOPS = [
  priced("matina_a", UM_MATINA, 4350),
  priced("matina_b", UM_MATINA, 300),
  priced("matina_c", UM_MATINA, 1200),
];

/** Two shops in one building (UM Bolton), one of them closed. */
export const BOLTON_SHOPS = [
  priced("bolton_a", UM_BOLTON, 2500),
  pin("bolton_b", UM_BOLTON, { label: "Closed", priceMinor: null, open: false, title: "bolton_b, closed" }),
];

/** Two shops about 120 m apart on one street: one pin at the default zoom, two pins a few zooms in. */
export const STREET_PAIR = [
  priced("street_a", { lat: 7.09, lng: 125.6 }, 1800),
  priced("street_b", { lat: 7.09, lng: 125.6011 }, 2200),
];

/** Shops far from everything: never grouped at the default zoom. */
export const LONE_SHOPS = [
  priced("lone_north", { lat: 7.1, lng: 125.62 }, 900),
  priced("lone_east", { lat: 7.08, lng: 125.64 }, 1500),
];

export const MAP_FIXTURE: PrinterPin[] = [...MATINA_SHOPS, ...BOLTON_SHOPS, ...STREET_PAIR, ...LONE_SHOPS];

/** The fit the map opens on for this fixture: zoom 14 over Davao. */
export const DEFAULT_ZOOM = 14;

/** `count` shops scattered over downtown Davao, for timing the grouping. */
export function scatteredPins(count: number): PrinterPin[] {
  let seed = 7;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: count }, (_, index) =>
    priced(`shop_${index}`, { lat: 7.04 + next() * 0.08, lng: 125.56 + next() * 0.1 }, 300 + Math.floor(next() * 9000)),
  );
}
