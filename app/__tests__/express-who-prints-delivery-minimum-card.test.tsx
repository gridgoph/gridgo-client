import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import type { ExpressShop } from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

// gridgo-client#574 (shot 015): the card said only "Can't deliver now",
// disabled, with no reason. One test: one press.
it("says on the card that delivery needs the minimum, and how to go on", async () => {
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

  fireEvent.press(await screen.findByRole("button", { name: /^Mark Prints, ₱113 total/ }));
  expect(await screen.findByText("Delivery needs ₱50 of printing")).toBeTruthy();
  expect(screen.getByText("Add pages, or pick it up. Pick up has no minimum.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Switch to Pick up · no minimum" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Go back and add pages" })).toBeTruthy();
  expect(screen.queryByText("Can't deliver now")).toBeNull();
  expect(screen.queryByRole("button", { name: "Review order" })).toBeNull();
});
