import type { ExpressShop } from "@/lib/api";
import {
  activeFilterNames,
  applyFilters,
  filtersHideAllLine,
  isExpressUnavailable,
  NO_FILTERS,
  printerPins,
  unavailableFootLine,
  unavailablePinLabel,
  unavailableWords,
} from "@/lib/printerMap";
import { printerCard } from "@/test/whoPrintsFixtures";

// gridgo-client#498 (768E5AFA): every printer that can take the order shows
// by default, filters only narrow, and approved shops that cannot take this
// Express job are greyed with the reason.
describe("the default map", () => {
  it("opens with no filter on, so every printer that can take it is kept", () => {
    const cards = [
      printerCard(),
      printerCard({ supplierId: "far", distanceMeters: 21_000, verificationLevel: "starter" }),
      printerCard({ supplierId: "closed", isOpenNow: false, selectable: false, openStatus: "closed" }),
    ];
    expect(activeFilterNames(NO_FILTERS)).toEqual([]);
    expect(applyFilters(cards, NO_FILTERS)).toEqual(cards);
  });

  it("names the filters that emptied the map", () => {
    expect(activeFilterNames({ ...NO_FILTERS, verified: true })).toEqual(["Verified"]);
    expect(filtersHideAllLine({ ...NO_FILTERS, verified: true })).toBe("Verified hides every printer that can take this.");
    expect(
      filtersHideAllLine({ ...NO_FILTERS, openNow: true, printerType: "home", services: ["stapling"], payments: ["cash"], maxMinor: 5000 }),
    ).toBe("Open now, Home printers only, Price, Stapling and Cash at pickup hide every printer that can take this.");
  });
});

describe("greyed shops", () => {
  const greyed = (reason: string | null) =>
    printerCard({ supplierId: `off_${reason}`, name: "Sample Shop", expressAvailable: false, unavailableReason: reason, selectable: false });

  it("are only the cards GRIDGO marks expressAvailable false", () => {
    expect(isExpressUnavailable(printerCard())).toBe(false);
    expect(isExpressUnavailable(printerCard({ expressAvailable: true }))).toBe(false);
    expect(isExpressUnavailable(greyed("express_off"))).toBe(true);
  });

  it("say why in one plain line, and read an unknown reason generically", () => {
    expect(unavailableWords(greyed("express_off"))).toBe("Not taking Express orders right now");
    expect(unavailableWords(greyed("product_not_offered"))).toBe("Doesn't print this through Express");
    expect(unavailableWords(greyed("closed_now"))).toBe("Closed now");
    expect(unavailableWords(greyed("too_far_for_delivery"))).toBe("Too far to deliver to you");
    expect(unavailableWords(greyed("something_new"))).toBe("Can't take this Express order right now");
    expect(unavailableWords(greyed(null))).toBe("Can't take this Express order right now");
    expect(unavailablePinLabel(greyed("too_far_for_delivery"))).toBe("Too far");
    expect(unavailablePinLabel(greyed("closed_now"))).toBe("Closed");
    expect(unavailablePinLabel(greyed("express_off"))).toBe("No Express");
  });

  it("pin grey with the reason instead of a total, never verified", () => {
    const card = { ...greyed("express_off"), verificationLevel: "verified", price: { totalMinor: 900, printedPages: 3, perPageMinor: 300, perPageMixed: false } } as ExpressShop;
    const [pin] = printerPins([card], { selectedId: null, areas: {}, minimumMinor: 5000 });
    expect(pin).toMatchObject({ label: "No Express", open: false, verified: false, unavailable: true });
    expect(pin.title).toBe("Sample Shop, can't take this Express order. Not taking Express orders right now.");
  });

  it("say how many are on the map when none can take the order", () => {
    expect(unavailableFootLine(1)).toBe("1 shop near you is on the map, but can't take this Express order. Tap it to see why.");
    expect(unavailableFootLine(4)).toMatch(/^4 shops near you are on the map/);
  });
});
