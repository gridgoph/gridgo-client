import type { ExpressShop } from "@/lib/api";
import { closedWords, deliveringCount, isUnderDeliveryMinimum, printerPins } from "@/lib/printerMap";
import { printerCard } from "@/test/whoPrintsFixtures";

// gridgo-client#574 (production run, 8 Dec): an open shop whose printing is
// under the Deliver minimum is sent `selectable: false`, `deliveryMinimumMet:
// false` and `unavailabilityReason: "express_delivery_minimum_not_met"`. It
// read "Can't deliver now", was counted as delivering, and its pin said Closed.

const priced = (totalMinor: number, overrides: Partial<ExpressShop> = {}) =>
  printerCard({
    price: { totalMinor, printedPages: 20, perPageMinor: 100, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 2500, totalMinor } as ExpressShop["quote"],
    ...overrides,
  });

const UNDER = priced(11_300, {
  supplierId: "under",
  name: "Mark Prints",
  selectable: false,
  deliveryMinimumMet: false,
  unavailabilityReason: "express_delivery_minimum_not_met",
});

it("knows a card under the delivery minimum from what GRIDGO sends, and only that", () => {
  expect(isUnderDeliveryMinimum(UNDER)).toBe(true);
  expect(isUnderDeliveryMinimum({ ...UNDER, unavailabilityReason: undefined })).toBe(true);
  expect(isUnderDeliveryMinimum(priced(16_900, { deliveryMinimumMet: true }))).toBe(false);
  // A pending card cannot know yet.
  expect(isUnderDeliveryMinimum(printerCard({ pricePending: true, deliveryMinimumMet: null }))).toBe(false);
  // A closed shop is not this case.
  expect(isUnderDeliveryMinimum(printerCard({ selectable: false, isOpenNow: false, openStatus: "closed" }))).toBe(false);
});

it("never says Closed or Can't deliver now for an open shop under the minimum", () => {
  expect(closedWords(UNDER, "delivery")).toBe("Under delivery minimum");
  // Closed shops keep their own words.
  expect(closedWords(printerCard({ selectable: false, isOpenNow: false, openStatus: "closed" }), "delivery")).toBe("Closed now");
  expect(closedWords(printerCard({ selectable: false }), "delivery")).toBe("Can't deliver now");
});

it("pins the minimum on that shop instead of Closed, beside a shop that delivers", () => {
  const pins = printerPins([priced(16_900, { supplierId: "able" }), UNDER], {
    selectedId: null,
    areas: {},
    minimumMinor: null,
    deliveryMinimumMinor: 5000,
  });
  expect(pins.map((pin) => [pin.id, pin.label])).toEqual([
    ["able", "₱169"],
    ["under", "₱50 min"],
  ]);
  expect(pins[1]).toMatchObject({ open: false, priceMinor: null });
  expect(pins[1].title).toBe("Mark Prints, delivery needs ₱50 of printing");
});

it("says the minimum on every pin when no shop reaches it", () => {
  const pins = printerPins([UNDER, { ...UNDER, supplierId: "under_2" }], { selectedId: null, areas: {}, minimumMinor: 5000, deliveryMinimumMinor: 5000 });
  expect(pins.map((pin) => pin.label)).toEqual(["₱50 min", "₱50 min"]);
});

it("counts only the printers that can deliver", () => {
  expect(deliveringCount([priced(16_900), UNDER], "delivery")).toBe(1);
  expect(deliveringCount([priced(16_900), UNDER], "pickup")).toBe(2);
});
