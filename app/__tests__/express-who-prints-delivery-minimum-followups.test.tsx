import { screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import type { ExpressShop } from "@/lib/api";
import { defaultPrint } from "@/lib/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

// Review follow-ups of gridgo-client#576 (Refs #574). No presses in this file.

/** A card GRIDGO marked under the Deliver minimum, as `POST /express/shops` sends it. */
const under = (supplierId: string, clientItemSubtotalMinor: number, overrides: Partial<ExpressShop> = {}) =>
  printerCard({
    supplierId,
    name: `Shop ${supplierId}`,
    selectable: false,
    deliveryMinimumMet: false,
    unavailabilityReason: "express_delivery_minimum_not_met",
    price: { totalMinor: clientItemSubtotalMinor + 6000, printedPages: 12, perPageMinor: 300, perPageMixed: false },
    quote: { clientItemSubtotalMinor, totalMinor: clientItemSubtotalMinor + 6000 } as ExpressShop["quote"],
    ...overrides,
  });

const able = printerCard({
  supplierId: "able",
  name: "Sample Print Hub",
  price: { totalMinor: 16_950, printedPages: 20, perPageMinor: 300, perPageMixed: false },
  quote: { clientItemSubtotalMinor: 7200, totalMinor: 16_950 } as ExpressShop["quote"],
});

// Follow-up 1: GRIDGO measures printing before its fee, so printing plus the
// fee can read ₱54 on a shop GRIDGO says is under ₱50. Its verdict decides.
it("shows the minimum panel, not 0 printers, when GRIDGO puts every shop under the minimum", async () => {
  const read = { ...printersRead([under("a", 5400), under("b", 5600)]), expressDeliveryMinimumMinor: 5000 };
  seedWhoPrints({ printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);
  expect(screen.getAllByText("Delivery needs ₱50 of printing").length).toBeGreaterThan(0);
  expect(screen.getByRole("button", { name: "Switch to Pick up · no minimum" })).toBeTruthy();
  expect(screen.queryByText(/0 printers deliver/)).toBeNull();
});

// Follow-up 3: the list row says why, in the card's words and GRIDGO's amount.
it("says on the list row that the shop is under the delivery minimum", async () => {
  const read = { ...printersRead([able, under("u", 2500)]), expressDeliveryMinimumMinor: 7550 };
  seedWhoPrints({ printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("1 printer delivers to you · totals include delivery")).toBeTruthy();
  expect(screen.getByText("Delivery needs ₱75.50 of printing")).toBeTruthy();
  expect(screen.getByLabelText(/^Shop u, .*Delivery needs ₱75\.50 of printing/)).toBeTruthy();
  // The shop that delivers carries no such line.
  expect(screen.getByLabelText(/^Sample Print Hub, /).props.accessibilityLabel).not.toMatch(/Delivery needs/);
});

// Follow-up 5: the shop-priced title counts the shops that print it, as before #576.
it("counts every shop that prints A3, as before", async () => {
  const a3 = { ...defaultPrint(WHO_PRINTS_FILE), paper: "a3" as const, colour: "colour" as const };
  const read = { ...printersRead([able, under("u", 2500)]), expressDeliveryMinimumMinor: 5000 };
  seedWhoPrints({ prints: [a3], printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText(/^2 shops print A3/)).toBeTruthy();
});
