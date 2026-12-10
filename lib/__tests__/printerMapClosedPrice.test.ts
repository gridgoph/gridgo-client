import type { ExpressPrinterLocation, ExpressShop } from "@/lib/api";
import { DELIVERY_HOURS_UNKNOWN } from "@/lib/gridgoHours";
import { chipSize, groupFace, groupsAtZoom, pinGroupsByZoom, pinGroupsFor } from "@/lib/pinGroups";
import {
  allShopsClosed,
  applyFilters,
  cardFacts,
  closedHoursLine,
  directoryPins,
  groupListRows,
  isClosedPrice,
  isClosedUnavailable,
  isExpressUnavailable,
  NO_FILTERS,
  printerPins,
  sortShops,
  unavailablePinLabel,
  unavailableWords,
} from "@/lib/printerMap";
import { printerCard } from "@/test/whoPrintsFixtures";

const manila = (iso: string) => new Date(`${iso}+08:00`);
const SUN_EVENING = manila("2026-12-13T18:00:00");
const MON_OPEN = "2026-12-14T00:00:00.000Z"; // Mon 8:00 AM Manila

function openShop(totalMinor: number, overrides: Partial<ExpressShop> = {}): ExpressShop {
  return printerCard({
    supplierId: "shop_open",
    name: "Sample Open Shop",
    distanceMeters: 450,
    walkingTimeMinutes: 5,
    jobsAhead: 2,
    readyAt: "2026-12-13T10:20:00.000Z",
    rating: { average: 4.6, count: 14 },
    price: { totalMinor, printedPages: 10, perPageMinor: Math.round(totalMinor / 10), perPageMixed: false },
    quote: { clientItemSubtotalMinor: totalMinor, totalMinor } as ExpressShop["quote"],
    ...overrides,
  });
}

function closedHoursShop(totalMinor: number, overrides: Partial<ExpressShop> = {}): ExpressShop {
  return printerCard({
    supplierId: "shop_closed_hours",
    name: "Sample Closed Shop",
    distanceMeters: 250,
    walkingTimeMinutes: 3,
    jobsAhead: 0,
    readyAt: null,
    isOpenNow: false,
    openStatus: "closed",
    selectable: false,
    expressAvailable: false,
    unavailableReason: "closed_hours",
    closedPrice: true,
    nextOpeningAt: MON_OPEN,
    rating: { average: 4.9, count: 40 },
    price: { totalMinor, printedPages: 10, perPageMinor: Math.round(totalMinor / 10), perPageMixed: false },
    quote: { clientItemSubtotalMinor: totalMinor, totalMinor } as ExpressShop["quote"],
    ...overrides,
  });
}

function onHoldShop(overrides: Partial<ExpressShop> = {}): ExpressShop {
  return printerCard({
    supplierId: "shop_on_hold",
    name: "Sample Hold Shop",
    distanceMeters: 200,
    catalogItemIds: [],
    isOpenNow: undefined,
    openStatus: undefined,
    selectable: false,
    expressAvailable: false,
    unavailableReason: "on_hold",
    quote: null,
    price: null,
    nextOpeningAt: null,
    hours: null,
    ...overrides,
  });
}

describe("closed-for-hours vs on-hold vs open shops (gridgo-api#597)", () => {
  it("recognizes closed_hours with closedPrice only, never on_hold or legacy closed_now", () => {
    const open = openShop(4500);
    const closed = closedHoursShop(3500);
    const hold = onHoldShop();
    const legacy = printerCard({
      supplierId: "legacy_closed",
      expressAvailable: false,
      unavailableReason: "closed_now",
      selectable: false,
    });
    const unpricedClosedHours = closedHoursShop(3500, { closedPrice: undefined, price: null, quote: null });

    expect(isClosedPrice(closed)).toBe(true);
    expect(isClosedPrice(open)).toBe(false);
    expect(isClosedPrice(hold)).toBe(false);
    expect(isClosedPrice(legacy)).toBe(false);
    expect(isClosedPrice(unpricedClosedHours)).toBe(false);
    // Still excluded from open/instant-checkout shops.
    expect(isExpressUnavailable(closed)).toBe(true);
    expect(isClosedUnavailable(closed)).toBe(true);
    expect(isClosedUnavailable(hold)).toBe(true);
    expect(isClosedUnavailable(legacy)).toBe(true);
    expect(allShopsClosed([closed, hold, legacy])).toBe(true);
  });

  it("formats closed_hours opening time in Davao time with honest fallbacks", () => {
    expect(closedHoursLine(closedHoursShop(3500, { nextOpeningAt: MON_OPEN }), SUN_EVENING)).toBe(
      "Closed today · Opens Mon 8:00 AM",
    );
    expect(
      closedHoursLine(
        closedHoursShop(3500, { nextOpeningAt: "2026-12-14T00:00:00.000Z" }),
        manila("2026-12-14T06:30:00"),
      ),
    ).toBe("Closed now · Opens 8:00 AM");
    expect(
      closedHoursLine(
        closedHoursShop(3500, { nextOpeningAt: "2026-12-28T00:00:00.000Z" }),
        SUN_EVENING,
      ),
    ).toBe("Closed today · Opens Mon, Dec 28, 8:00 AM");
    expect(closedHoursLine(closedHoursShop(3500, { nextOpeningAt: null, hours: null }), SUN_EVENING)).toBe("Closed now");
    expect(unavailableWords(closedHoursShop(3500, { nextOpeningAt: MON_OPEN }), null, SUN_EVENING)).toBe(
      "Closed today · Opens Mon 8:00 AM",
    );
  });

  it("keeps on_hold neutral ('Closed' / 'Closed now') and never reveals why a shop is on hold", () => {
    const hold = onHoldShop();
    expect(unavailablePinLabel(hold)).toBe("Closed");
    expect(unavailableWords(hold)).toBe("Closed now");
    expect(unavailableWords(hold)).not.toMatch(/hold|pause|missed|overdue|suspend|fee/i);
    // On Deliver outside GRIDGO rider hours, ambiguous on_hold keeps C12 delivery-pause wording.
    const pause = { opens: "8:00 AM tomorrow", known: true };
    expect(unavailablePinLabel(hold, pause)).toBe("No delivery now");
    expect(unavailablePinLabel(hold, DELIVERY_HOURS_UNKNOWN)).toBe("Unavailable now");
    expect(unavailablePinLabel({ ...hold, openStatus: "paused" }, pause)).toBe("Closed");
  });

  it("pins closed_hours with its total, moon flag, blue tick when verified, and null priceMinor; keeps on_hold unpriced", () => {
    const open = openShop(4500);
    const closedVerified = closedHoursShop(3500, { supplierId: "ch_v", verificationLevel: "verified" });
    const closedStarter = closedHoursShop(3000, { supplierId: "ch_s", verificationLevel: "starter" });
    const closedPending = closedHoursShop(3000, {
      supplierId: "ch_p",
      pricePending: true,
      price: null,
      quote: null,
    });
    const hold = onHoldShop({ verificationLevel: "verified" });
    const legacy = printerCard({
      supplierId: "legacy",
      name: "Sample Legacy Shop",
      expressAvailable: false,
      unavailableReason: "closed_now",
      selectable: false,
      verificationLevel: "verified",
    });

    const pins = printerPins([open, closedVerified, closedStarter, closedPending, hold, legacy], {
      selectedId: "ch_v",
      areas: {},
      minimumMinor: null,
    });

    expect(pins[0]).toMatchObject({ id: "shop_open", label: "₱45", priceMinor: 4500, open: true, verified: true });
    expect(pins[0].closedPrice).toBeUndefined();

    expect(pins[1]).toMatchObject({
      id: "ch_v",
      label: "₱35",
      priceMinor: null,
      open: false,
      closedPrice: true,
      verified: true,
      selected: true,
    });
    expect(pins[1].unavailable).toBeUndefined();

    expect(pins[2]).toMatchObject({
      id: "ch_s",
      label: "₱30",
      priceMinor: null,
      open: false,
      closedPrice: true,
      verified: false,
    });

    expect(pins[3]).toMatchObject({
      id: "ch_p",
      label: "Finding price…",
      priceMinor: null,
      open: false,
      closedPrice: true,
    });

    expect(pins[4]).toMatchObject({
      id: "shop_on_hold",
      label: "Closed",
      open: false,
      verified: false,
      unavailable: true,
    });
    expect(pins[4].closedPrice).toBeUndefined();

    expect(pins[5]).toMatchObject({
      id: "legacy",
      label: "Closed",
      open: false,
      verified: false,
      unavailable: true,
    });
    expect(pins[5].closedPrice).toBeUndefined();
  });

  it("handles closed_hours and on_hold in location-only directoryPins without falling back to 'No Express'", () => {
    const rows: ExpressPrinterLocation[] = [
      { supplierId: "a", name: "Sample A", printerType: "shop", barangay: null, location: { lat: 7.07, lng: 125.61 }, availability: "closed_hours" },
      { supplierId: "b", name: "Sample B", printerType: "shop", barangay: null, location: { lat: 7.08, lng: 125.62 }, availability: "on_hold" },
      { supplierId: "c", name: "Sample C", printerType: "shop", barangay: null, location: { lat: 7.09, lng: 125.63 }, availability: "closed_now" },
    ];
    const pins = directoryPins(rows, {});
    expect(pins.map((pin) => pin.label)).toEqual(["Closed", "Closed", "Closed"]);
  });

  it("hides 'in line' and ready time on closed cards while keeping distance, walk time, and busy open shop queue counts", () => {
    const now = manila("2026-12-13T18:10:00");
    const open = openShop(4500, { distanceMeters: 250, walkingTimeMinutes: 3, jobsAhead: 1 });
    // Switch-off busy shop: open, selectable false, no closed-price fields — queue count must stay visible.
    const busy = openShop(4500, {
      supplierId: "shop_busy",
      distanceMeters: 300,
      walkingTimeMinutes: 4,
      isOpenNow: true,
      openStatus: "open",
      selectable: false,
      jobsAhead: 6,
      readyAt: "2026-12-13T10:11:00.000Z",
    });
    const closed = closedHoursShop(3500, {
      distanceMeters: 250,
      walkingTimeMinutes: 3,
      jobsAhead: 0,
      readyAt: "2026-12-13T10:20:00.000Z",
    });
    expect(cardFacts(open, "pickup", now)).toBe("250 m · 3 min walk · 1 in line · ready in ~10 min");
    expect(cardFacts(busy, "pickup", now)).toBe("300 m · 4 min walk · 6 in line · ready now");
    expect(cardFacts(busy, "delivery", now)).toBe("300 m · 6 in line · ready now");
    expect(cardFacts(closed, "pickup", now)).toBe("250 m · 3 min walk");
    expect(cardFacts(closed, "delivery", now)).toBe("250 m");
  });

  it("labels closed-price rows cleanly in same-building group lists", () => {
    const pins = printerPins([openShop(4500), closedHoursShop(3500), onHoldShop()], {
      selectedId: null,
      areas: {},
      minimumMinor: null,
    });
    expect(groupListRows(pins, ["shop_open", "shop_closed_hours", "shop_on_hold"])).toEqual([
      { id: "shop_open", name: "Sample Open Shop", line: "₱45 · Open" },
      { id: "shop_closed_hours", name: "Sample Closed Shop", line: "₱35 · Closed" },
      { id: "shop_on_hold", name: "Sample Hold Shop", line: "Closed" },
    ]);
  });
});

describe("sorting, filtering, and grouping rules (gridgo-api#597)", () => {
  it("always sorts open shops first and uses open shops only for every sort including cheapest and Shortest line", () => {
    const openExpensive = openShop(6000, { supplierId: "open_a", distanceMeters: 800, jobsAhead: 4, rating: { average: 4.2, count: 10 }, readyAt: "2026-12-13T10:40:00.000Z" });
    const openCheap = openShop(4000, { supplierId: "open_b", distanceMeters: 500, jobsAhead: 1, rating: { average: 4.8, count: 20 }, readyAt: "2026-12-13T10:15:00.000Z" });
    const closedCheaper = closedHoursShop(1000, { supplierId: "closed_cheap", distanceMeters: 100, jobsAhead: 0, rating: { average: 5.0, count: 99 } });
    const hold = onHoldShop({ supplierId: "hold_near", distanceMeters: 50 });
    const mixed = [closedCheaper, openExpensive, hold, openCheap];

    for (const sort of ["nearest", "cheapest", "top_rated", "fewest_jobs", "ready_soonest"] as const) {
      expect(sortShops(mixed, sort).map((shop) => shop.supplierId)).toEqual([
        "open_b",
        "open_a",
        "closed_cheap",
        "hold_near",
      ]);
    }
  });

  it("filters verified closed_hours shops in and hides all closed shops when Open now is on", () => {
    const openVerified = openShop(4500, { supplierId: "open_v", verificationLevel: "verified" });
    const openStarter = openShop(4000, { supplierId: "open_s", verificationLevel: "starter" });
    const closedVerified = closedHoursShop(3500, { supplierId: "closed_v", verificationLevel: "verified" });
    const closedStarter = closedHoursShop(3000, { supplierId: "closed_s", verificationLevel: "starter" });
    const cards = [openVerified, openStarter, closedVerified, closedStarter];

    expect(applyFilters(cards, NO_FILTERS).map((c) => c.supplierId)).toEqual(["open_v", "open_s", "closed_v", "closed_s"]);
    expect(applyFilters(cards, { ...NO_FILTERS, verified: true }).map((c) => c.supplierId)).toEqual(["open_v", "closed_v"]);
    expect(applyFilters(cards, { ...NO_FILTERS, openNow: true }).map((c) => c.supplierId)).toEqual(["open_v", "open_s"]);
    expect(applyFilters(cards, { ...NO_FILTERS, verified: true, openNow: true }).map((c) => c.supplierId)).toEqual(["open_v"]);
  });

  it("never counts closed priced pins as the lowest price in grouped pins", () => {
    const spot = { lat: 7.07, lng: 125.61 };
    const openPin = printerPins([openShop(4500, { location: spot })], { selectedId: null, areas: {}, minimumMinor: null })[0];
    const cheapClosedPin = printerPins([closedHoursShop(1000, { supplierId: "c1", location: spot })], {
      selectedId: null,
      areas: {},
      minimumMinor: null,
    })[0];
    const secondClosedPin = printerPins([closedHoursShop(1000, { supplierId: "c2", location: spot })], {
      selectedId: null,
      areas: {},
      minimumMinor: null,
    })[0];
    const thirdClosedPin = printerPins([closedHoursShop(2500, { supplierId: "c3", location: spot })], {
      selectedId: null,
      areas: {},
      minimumMinor: null,
    })[0];
    const holdPin = printerPins([onHoldShop({ supplierId: "h1", location: spot })], {
      selectedId: null,
      areas: {},
      minimumMinor: null,
    })[0];
    const tooFarPin = printerPins(
      [printerCard({ supplierId: "tf", location: spot, expressAvailable: false, unavailableReason: "too_far_for_delivery", selectable: false })],
      { selectedId: null, areas: {}, minimumMinor: null },
    )[0];

    // Open + cheaper closed: lowest open price wins.
    expect(groupFace([openPin, cheapClosedPin], [0, 1])).toMatchObject({ label: "from ₱45", closed: false });
    const [group] = groupsAtZoom(pinGroupsByZoom([openPin, cheapClosedPin]), 15);
    expect(group).toMatchObject({ label: "from ₱45", closed: false });

    // All closed_hours (even when sharing the same total) never show a price on the group pin.
    expect(groupFace([cheapClosedPin, secondClosedPin], [0, 1])).toMatchObject({
      label: "Closed",
      closed: true,
      title: "2 shops here, all closed, double tap to zoom",
    });
    expect(groupFace([cheapClosedPin, thirdClosedPin], [0, 1])).toMatchObject({
      label: "Closed",
      closed: true,
      title: "2 shops here, all closed, double tap to zoom",
    });
    expect(groupFace([cheapClosedPin, holdPin], [0, 1])).toMatchObject({
      label: "Closed",
      closed: true,
      title: "2 shops here, all closed, double tap to zoom",
    });
    // Mix of closed_hours and too_far reads Not available.
    expect(groupFace([cheapClosedPin, tooFarPin], [0, 1])).toMatchObject({
      label: "Not available",
      closed: true,
    });

    // Moon width is accounted for in chipSize and pinGroupsFor cache key.
    expect(chipSize(cheapClosedPin).width).toBeGreaterThan(chipSize({ ...cheapClosedPin, closedPrice: false }).width);
    const cached = pinGroupsFor([cheapClosedPin, secondClosedPin]);
    expect(pinGroupsFor([{ ...cheapClosedPin, closedPrice: false }, secondClosedPin])).not.toBe(cached);
  });
});
