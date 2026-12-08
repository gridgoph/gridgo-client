import { screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import type { ExpressShop } from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

// gridgo-client#574: "2 printers deliver to you" counted a shop GRIDGO had
// marked under the delivery minimum. No presses in this file.
it("does not count a shop under the delivery minimum as delivering", async () => {
  const able = printerCard({
    supplierId: "able",
    name: "Sample Print Hub",
    price: { totalMinor: 16_950, printedPages: 20, perPageMinor: 300, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 7200, totalMinor: 16_950 } as ExpressShop["quote"],
  });
  const under = printerCard({
    supplierId: "under",
    name: "Mark Prints",
    selectable: false,
    deliveryMinimumMet: false,
    unavailabilityReason: "express_delivery_minimum_not_met",
    price: { totalMinor: 11_300, printedPages: 20, perPageMinor: 100, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 2500, totalMinor: 11_300 } as ExpressShop["quote"],
  });
  const read = { ...printersRead([able, under]), expressDeliveryMinimumMinor: 5000 };
  seedWhoPrints({ printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("1 printer delivers to you · totals include delivery")).toBeTruthy();
  expect(screen.queryByText(/2 printers deliver/)).toBeNull();
});
