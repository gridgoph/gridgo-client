import { applyFilters, FINDING_PRICE, mapTitle, NO_FILTERS, printerPins, underDeliveryMinimum } from "@/lib/printerMap";
import { printerCard } from "@/test/whoPrintsFixtures";

// gridgo-api#543: a shop offering the print while the files are prepared.
const pending = printerCard({ pricePending: true, quote: null, price: null });

it("pins a pending shop as finding its price, and a closed one as closed", () => {
  const closed = printerCard({ supplierId: "shut", pricePending: true, isOpenNow: false, selectable: false, openStatus: "closed" });
  const pins = printerPins([pending, closed], { selectedId: null, areas: {}, minimumMinor: null });
  expect(pins.map((pin) => pin.label)).toEqual([FINDING_PRICE, "Closed"]);
  expect(pins[0].title).toBe(`Corner Print, ${FINDING_PRICE}`);
});

it("says prices are being found in the panel title, never a zero", () => {
  expect(mapTitle(3, "pickup", false, "A3", true)).toBe("3 printers near you · finding prices…");
  expect(mapTitle(1, "delivery", false, "A3", true)).toBe("1 printer delivers to you · finding prices…");
  expect(mapTitle(2, "pickup", true, "plans", true)).toBe("2 shops print plans · finding prices…");
});

it("keeps a pending shop through a price range it cannot be judged against yet", () => {
  const filters = { ...NO_FILTERS, maxMinor: 1000 };
  expect(applyFilters([pending, printerCard({ supplierId: "dear", price: { totalMinor: 9900, printedPages: 1, perPageMinor: 9900, perPageMixed: false } })], filters).map((card) => card.supplierId)).toEqual(["shop_1"]);
});

it("never puts pending shops under the Deliver minimum", () => {
  expect(underDeliveryMinimum([pending], "delivery", 5000)).toBe(false);
});
