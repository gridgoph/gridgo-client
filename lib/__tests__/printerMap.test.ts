import type { ExpressPrinterLocation, ExpressShop } from "@/lib/api";
import { buildMapHtml, parseMapMessage, printerMapModel } from "@/lib/mapHtml";
import {
  activeFilterCount,
  directoryPins,
  applyFilters,
  cardFacts,
  cardPriceWords,
  feeRuleWords,
  filterCounts,
  forPaper,
  framedDirectoryIds,
  framedPrinterIds,
  groupListRows,
  homeArea,
  homeAreas,
  initials,
  mapDetail,
  mapSort,
  mapTitle,
  minimumPanelLine,
  NO_FILTERS,
  orderLine,
  orderPages,
  pinPesos,
  priceHistogram,
  topShopLabel,
  printerPins,
  readyWords,
  underDeliveryMinimum,
} from "@/lib/printerMap";
import { printerCard } from "@/test/whoPrintsFixtures";

// gridgo-client#478 (1A336F51): the full-screen Express "Who prints it?" map.

function priced(totalMinor: number, overrides: Partial<ExpressShop> = {}): ExpressShop {
  return printerCard({
    price: { totalMinor, printedPages: 12, perPageMinor: 300, perPageMixed: false },
    quote: { clientItemSubtotalMinor: totalMinor } as ExpressShop["quote"],
    ...overrides,
  });
}

const HOME = priced(2900, {
  supplierId: "home_1",
  name: "Sample Heights",
  printerType: "home",
  location: null,
  barangay: "Sample Heights",
  distanceApproximate: true,
  distanceMeters: 800,
});

it("reads the five sorts, and an older sort as its nearest match", () => {
  expect(mapSort("cheapest")).toBe("cheapest");
  expect(mapSort("fewest_jobs")).toBe("fewest_jobs");
  expect(mapSort("fastest")).toBe("ready_soonest");
  expect(mapSort("lowest_price")).toBe("cheapest");
  expect(mapSort("nearby")).toBe("nearest");
  expect(mapSort(undefined)).toBe("nearest");
});

it("puts the quote's own total on a pin, never a sum it made", () => {
  const pins = printerPins([priced(4350, { supplierId: "a" }), priced(2900, { supplierId: "b" })], {
    selectedId: "b",
    areas: {},
    minimumMinor: null,
  });
  expect(pins.map((pin) => [pin.id, pin.label, pin.selected])).toEqual([
    ["a", "₱43.50", false],
    ["b", "₱29", true],
  ]);
  expect(pinPesos(1_250_00)).toBe("₱1,250");
});

it("draws a home printer over its barangay only, and only once the barangay is placed", () => {
  expect(homeArea(HOME)).toBe("Brgy. Sample Heights");
  expect(homeArea({ ...HOME, barangay: "Barangay Sample Heights" })).toBe("Brgy. Sample Heights");
  expect(homeAreas([HOME, { ...HOME, supplierId: "home_2" }, priced(100)])).toEqual(["Brgy. Sample Heights"]);
  // Not placed yet: no pin at all, and never a guess.
  expect(printerPins([HOME], { selectedId: null, areas: {}, minimumMinor: null })).toEqual([]);
  const [pin] = printerPins([HOME], { selectedId: null, areas: { "Brgy. Sample Heights": { lat: 7.05, lng: 125.58 } }, minimumMinor: null });
  expect(pin).toMatchObject({ kind: "home", lat: 7.05, lng: 125.58, area: "Brgy. Sample Heights", label: "₱29" });
  expect(pin.title).toBe("Home printer in Brgy. Sample Heights, ₱29");
});

it("says Closed on a closed printer and the minimum on every pin under it", () => {
  const pins = printerPins(
    [priced(600, { supplierId: "a" }), priced(600, { supplierId: "shut", isOpenNow: false, selectable: false, openStatus: "closed" })],
    { selectedId: null, areas: {}, minimumMinor: 5000 },
  );
  expect(pins.map((pin) => pin.label)).toEqual(["₱50 min", "Closed"]);
});

it("filters on the phone and counts every choice before filtering", () => {
  const cards = [
    priced(2900, { supplierId: "a", services: ["stapling"], paymentMethods: ["cash", "qr_ph"], topShop: true }),
    priced(4350, { supplierId: "b", verificationLevel: "starter", services: ["binding"], paymentMethods: ["qr_ph"] }),
    priced(5800, { supplierId: "c", isOpenNow: false, selectable: false, openStatus: "closed" }),
    HOME,
  ];
  expect(applyFilters(cards, NO_FILTERS)).toHaveLength(4);
  expect(applyFilters(cards, { ...NO_FILTERS, verified: true }).map((card) => card.supplierId)).toEqual(["a", "c", "home_1"]);
  expect(applyFilters(cards, { ...NO_FILTERS, openNow: true, printerType: "shop" }).map((card) => card.supplierId)).toEqual(["a", "b"]);
  expect(applyFilters(cards, { ...NO_FILTERS, printerType: "home" }).map((card) => card.supplierId)).toEqual(["home_1"]);
  expect(applyFilters(cards, { ...NO_FILTERS, topShops: true, payments: ["cash"] }).map((card) => card.supplierId)).toEqual(["a"]);
  expect(applyFilters(cards, { ...NO_FILTERS, minMinor: 3000, maxMinor: 5000 }).map((card) => card.supplierId)).toEqual(["b"]);
  expect(applyFilters(cards, { ...NO_FILTERS, priceBasis: "perPage", maxMinor: 200 })).toEqual([]);
  expect(activeFilterCount({ ...NO_FILTERS, verified: true, openNow: true })).toBe(2);
  expect(activeFilterCount({ ...NO_FILTERS, minMinor: 1, services: ["stapling", "rush"] })).toBe(3);
  expect(filterCounts(cards)).toMatchObject({ verified: 3, openNow: 3, topShops: 1, shop: 3, home: 1, services: { stapling: 1, binding: 1 }, payments: { cash: 1, qr_ph: 2 } });
});

it("buckets the prices for the Price histogram", () => {
  const histogram = priceHistogram([priced(2500), priced(2500), priced(6000)], "total");
  expect(histogram).toMatchObject({ minMinor: 2500, maxMinor: 6000 });
  expect(histogram?.buckets[0].count).toBe(2);
  expect(histogram?.buckets[histogram.buckets.length - 1].count).toBe(1);
  expect(priceHistogram([printerCard()], "total")).toBeNull();
});

it("keeps home printers off an A3 map", () => {
  expect(forPaper([priced(100), HOME], true)).toHaveLength(1);
  expect(forPaper([priced(100), HOME], false)).toHaveLength(2);
});

it("offers Pick up when GRIDGO puts every printer under the Deliver minimum", () => {
  const short = { selectable: false, deliveryMinimumMet: false, unavailabilityReason: "express_delivery_minimum_not_met" } as const;
  const small = [priced(600, { supplierId: "a", ...short }), priced(700, { supplierId: "b", ...short })];
  expect(underDeliveryMinimum(small, "delivery")).toBe(true);
  expect(underDeliveryMinimum(small, "pickup")).toBe(false);
  expect(underDeliveryMinimum([...small, priced(5200)], "delivery")).toBe(false);
  expect(underDeliveryMinimum([printerCard()], "delivery")).toBe(false);
  // GRIDGO's verdict, never the app's own sum: a small total GRIDGO did not mark is not under it.
  expect(underDeliveryMinimum([priced(600), priced(700, { supplierId: "b" })], "delivery")).toBe(false);
  expect(minimumPanelLine(small, 2, 5000)).toBe("Your order is ₱6 (2 pages). Add pages, or pick it up. Pick up has no minimum.");
  // The minimum is on printing before the fee, so that is the figure said, also when the fee takes the order past it.
  const quoted = (printingMinor: number, gridgoFeeMinor: number) =>
    priced(printingMinor + gridgoFeeMinor, { ...short, quote: { clientItemSubtotalMinor: printingMinor + gridgoFeeMinor, printingMinor, gridgoFeeMinor } as ExpressShop["quote"] });
  expect(minimumPanelLine([quoted(1200, 500)], 3, 5000)).toBe("Your printing is ₱12 (3 pages). Add pages, or pick it up. Pick up has no minimum.");
  expect(minimumPanelLine([quoted(4400, 900)], 11, 5000)).toBe("Your printing is ₱44 (11 pages). Add pages, or pick it up. Pick up has no minimum.");
  // Printing plus GRIDGO's fee can read over the minimum GRIDGO measured it under: no figure that contradicts the headline.
  expect(minimumPanelLine([priced(5400, { supplierId: "a", ...short })], 12, 5000)).toBe("Add pages, or pick it up. Pick up has no minimum.");
});

it("writes the bottom bar the way the report does", () => {
  const prints = [{ paper: "a4" as const, colour: "bw" as const }];
  const cards = [priced(4350)];
  expect(orderLine(prints, orderPages(cards), false)).toBe("12 pages · A4 · B&W");
  expect(orderLine([{ paper: "a3", colour: "colour" }], 2, true)).toBe("2 sheets · A3 · colour");
  expect(mapTitle(7, "pickup", false)).toBe("7 printers available");
  expect(mapTitle(6, "delivery", false)).toBe("6 printers deliver to you · totals include delivery");
  expect(mapTitle(3, "pickup", true)).toBe("3 shops print A3 · prices are your total");
  expect(mapDetail({ hasHome: true, order: "12 pages · A4 · B&W", fulfilment: "pickup", placeLabel: null, shopPrices: false, feeWords: null, revealedOn: "accept" })).toBe(
    "12 pages · A4 · B&W · Home printers show their barangay. The exact spot appears after they accept.",
  );
  expect(mapDetail({ hasHome: true, order: "30 pages · A4 · B&W", fulfilment: "delivery", placeLabel: "Sample Gate 2", shopPrices: false, feeWords: null, revealedOn: "accept" })).toBe(
    "30 pages · A4 · B&W · to Sample Gate 2. Home printers show their barangay only.",
  );
  const fee = feeRuleWords([priced(100, { quote: { gridgoFeeMinor: 500, gridgoFeeRule: { minimumMinor: 500, rateBasisPoints: 2000, applied: "rate" } } as ExpressShop["quote"] })]);
  expect(fee).toBe("GRIDGO adds 20% (min ₱5)");
  expect(mapDetail({ hasHome: false, order: "2 sheets · A3 · colour", fulfilment: "pickup", placeLabel: null, shopPrices: true, feeWords: fee, revealedOn: "accept" })).toBe(
    "2 sheets · A3 · colour. Each shop sets its own A3 price; GRIDGO adds 20% (min ₱5).",
  );
  // 7AF18935: a zero-fee quote names no rule, and a rate keeps its precision.
  const rule = (bps: number, feeMinor: number) =>
    priced(100, { quote: { gridgoFeeMinor: feeMinor, gridgoFeeRule: { minimumMinor: 0, rateBasisPoints: bps, applied: "rate" } } as ExpressShop["quote"] });
  expect(feeRuleWords([rule(0, 0)])).toBeNull();
  expect(feeRuleWords([rule(2000, 0)])).toBeNull();
  expect(feeRuleWords([rule(1, 1)])).toBe("GRIDGO adds 0.01% (min ₱0)");
  expect(feeRuleWords([rule(1250, 50)])).toBe("GRIDGO adds 12.5% (min ₱0)");
  // No rate and no minimum: a ₱0.40 fee is the ₱25.10 → ₱25.50 rounding alone, said as such.
  const rounding = (step?: number) =>
    priced(100, { quote: { gridgoFeeMinor: 40, gridgoFeeRule: { minimumMinor: 0, rateBasisPoints: 0, applied: "rate", roundTotalUpToMinor: step } } as ExpressShop["quote"] });
  expect(feeRuleWords([rounding(50)])).toBe("GRIDGO rounds the total up to the next ₱0.50");
  expect(feeRuleWords([rounding(100)])).toBe("GRIDGO rounds the total up to the next ₱1");
  expect(feeRuleWords([rounding()])).toBeNull();
  // Operations hides the fee: no fee words at all.
  expect(mapDetail({ hasHome: false, order: "2 sheets · A3 · colour", fulfilment: "pickup", placeLabel: null, shopPrices: true, feeWords: null, revealedOn: "accept" })).not.toMatch(/GRIDGO adds/);
});

it("reads a shop card's facts, and a home's distance only as an approximation", () => {
  const now = new Date("2026-11-30T05:00:00.000Z");
  const shop = priced(4350, { distanceMeters: 240, walkingTimeMinutes: 3, jobsAhead: 1, readyAt: "2026-11-30T05:10:00.000Z" });
  expect(cardFacts(shop, "pickup", now)).toBe("250 m · 3 min walk · 1 in line · ready in ~10 min");
  expect(cardFacts(shop, "delivery", now)).toBe("250 m · 1 in line · ready in ~10 min");
  expect(cardFacts({ ...HOME, readyAt: "2026-11-30T05:23:00.000Z" }, "pickup", now)).toBe("Brgy. Sample Heights · about 1 km · ready in ~25 min");
  expect(readyWords("2026-11-30T05:00:30.000Z", now)).toBe("ready now");
  expect(cardPriceWords(shop, false)).toEqual({ total: "₱43.50", perPage: "₱3/page" });
  expect(cardPriceWords(priced(100, { price: { totalMinor: 100, printedPages: 2, perPageMinor: 450, perPageMixed: true } }), true).perPage).toBe("about ₱4.50/sheet");
  expect(initials("Sample Print Hub")).toBe("SP");
  expect(initials("Copyshop")).toBe("CO");
});

it("draws the pins on the map page and reads a tap back", () => {
  const pins = printerPins([priced(4350, { supplierId: "a" }), HOME], {
    selectedId: null,
    areas: { "Brgy. Sample Heights": { lat: 7.05, lng: 125.58 } },
    minimumMinor: null,
  });
  const model = printerMapModel({ theme: "dark", place: { lat: 7.07, lng: 125.61, label: "Home" }, printers: pins, routeColor: "#FFDE58", padBottom: 140, recenterKey: 0 });
  // A saved place is a pin, not "you are here": the phone did not measure it.
  expect(model).toMatchObject({ dropoff: { lat: 7.07, lng: 125.61 }, selfDot: false, padBottom: 140, frame: ["a", "home_1"] });
  expect(model.pickable).toBeFalsy();
  const html = buildMapHtml(model);
  expect(html).toContain("drawPrinters(m, bounds)");
  expect(html).toContain("₱43.50");
  expect(html).toContain("Brgy. Sample Heights");
  expect(parseMapMessage(JSON.stringify({ type: "printer", id: "a" }))).toEqual({ type: "printer", id: "a" });
  expect(parseMapMessage(JSON.stringify({ type: "printer", id: "" }))).toBeNull();
});

it("frames the nearest printers on the map, so one far printer cannot zoom the city out", () => {
  const cards = Array.from({ length: 8 }, (_, index) =>
    priced(1000, { supplierId: `s${index}`, distanceMeters: index === 0 ? 12_000 : 300 * index }),
  );
  const pins = printerPins(cards, { selectedId: null, areas: {}, minimumMinor: null });
  expect(framedPrinterIds(cards, pins)).toEqual(["s1", "s2", "s3", "s4", "s5", "s6"]);
  // A home printer not yet placed has no pin, so it is never framed.
  expect(framedPrinterIds([HOME, ...cards.slice(1, 3)], pins)).toEqual(["s1", "s2"]);
  const model = printerMapModel({ theme: "light", place: null, printers: pins, routeColor: "#FFDE58", padBottom: 0, recenterKey: 0, frame: ["s2", "s1"] });
  expect(model.frame).toEqual(["s1", "s2"]);
  expect(buildMapHtml(model)).toContain("m.frame.indexOf(p.id) !== -1");
});

// 862A3564: the Top Shop badge carries the month it was earned, nothing else.
describe("topShopLabel", () => {
  const badge = { type: "top_shop", month: "2026-11", validFrom: "2026-11-30T16:00:00.000Z", validUntil: "2026-12-31T16:00:00.000Z" };
  const now = new Date("2026-12-05T02:00:00.000Z");

  it("names the earned month", () => {
    expect(topShopLabel({ topShopBadge: badge }, now)).toBe("TOP SHOP · NOV");
    expect(topShopLabel({ topShopBadge: { ...badge, month: "2026-12" } }, now)).toBe("TOP SHOP · DEC");
  });

  it("draws nothing without an award, with a bad month, or once it has lapsed", () => {
    expect(topShopLabel({ topShopBadge: null }, now)).toBeNull();
    expect(topShopLabel({}, now)).toBeNull();
    expect(topShopLabel({ topShopBadge: { ...badge, month: "2026-13" } }, now)).toBeNull();
    expect(topShopLabel({ topShopBadge: { ...badge, type: "other" } }, now)).toBeNull();
    expect(topShopLabel({ topShopBadge: badge }, new Date("2026-12-31T16:00:00.000Z"))).toBeNull();
  });
});

it("shows file-free shop locations without prices or selection, and places homes only by barangay", () => {
  const row: ExpressPrinterLocation = {
    supplierId: "shop", name: "Shop", printerType: "shop", barangay: null,
    availability: "closed_now", location: { lat: 7.07, lng: 125.61, label: "Counter" },
  };
  // Even a malformed home projection carrying coordinates cannot place the home.
  const home = { ...row, printerType: "home", barangay: "Sample Heights", availability: "open" } as const;
  expect(directoryPins([home], {})).toEqual([]);
  const pins = directoryPins([row, home], { "Brgy. Sample Heights": { lat: 7.05, lng: 125.58 } });
  expect(pins[0]).toMatchObject({ label: "Closed", unavailable: true, locationOnly: true, selected: false });
  expect(pins[1]).toMatchObject({ lat: 7.05, lng: 125.58, label: "Checking…", locationOnly: true, selected: false });
});

it("keeps the nearest six open printers in frame when file-aware cards replace the directory", () => {
  const place = { lat: 7.07, lng: 125.61 };
  const directory: ExpressPrinterLocation[] = Array.from({ length: 10 }, (_, i) => ({
    supplierId: String(i), printerType: "shop", name: `Counter ${i}`, barangay: null,
    availability: i === 0 || i === 9 ? "closed_now" : "open",
    location: { lat: place.lat + i / 100, lng: place.lng, label: "Counter" },
  }));
  const pins = directoryPins([...directory].reverse(), {});
  const cards = directory.filter((row) => row.availability === "open").map((row) => priced(1000, {
    supplierId: row.supplierId, location: row.location, distanceMeters: Number(row.supplierId) * 1112,
  }));
  const frame = framedDirectoryIds(pins, place);
  expect(frame).toEqual(["1", "2", "3", "4", "5", "6"]);
  expect(frame).toEqual(framedPrinterIds(cards, printerPins(cards, { selectedId: null, areas: {}, minimumMinor: null })));
  expect(framedDirectoryIds(pins.filter((pin) => !pin.open), place)).toEqual(["0", "9"]);
  expect(framedDirectoryIds(pins, null)).toHaveLength(6);
});

it("draws the 'you are here' dot only for a point the phone measured", () => {
  const base = { theme: "light" as const, printers: [], routeColor: "#FFDE58", padBottom: 0, recenterKey: 0 };
  expect(printerMapModel({ ...base, place: { lat: 7.07, lng: 125.61, label: "My location", measured: true } }).selfDot).toBe(true);
  expect(printerMapModel({ ...base, place: { lat: 7.07, lng: 125.61, label: "Dropped pin" } }).selfDot).toBe(false);
  expect(printerMapModel({ ...base, place: { lat: 7.07, lng: 125.61, label: "Home", measured: false } }).selfDot).toBe(false);
});

// The list a too-big same-building group opens (review of #565): only what the pins say.
it("lists a group's shops with their name, their pin's label and whether they are open", () => {
  const pins = printerPins(
    [
      priced(300, { supplierId: "a", name: "Shop A", location: { lat: 7.07, lng: 125.6 } }),
      priced(500, { supplierId: "b", name: "Shop B", location: { lat: 7.07, lng: 125.6 }, expressAvailable: false, unavailableReason: "too_far_for_delivery" } as Partial<ExpressShop>),
    ],
    { selectedId: null, areas: {}, minimumMinor: null },
  );
  expect(groupListRows(pins, ["a", "b", "missing"])).toEqual([
    { id: "a", name: "Shop A", line: "₱3 · Open" },
    { id: "b", name: "Shop B", line: "Too far · Not available" },
  ]);
});
