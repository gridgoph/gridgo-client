import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import type { ExpressShop } from "@/lib/api";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

// Dev end-to-end run, 6 Dec (shots 014–015): "Go back and add pages" opened a
// four-page document's colour-by-page view, where there is no copies stepper.
it("Go back and add pages opens Preview on its settings, where the copies are", async () => {
  const cheap = printerCard({
    price: { totalMinor: 600, printedPages: 4, perPageMinor: 150, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 600 } as ExpressShop["quote"],
    // As GRIDGO marks it (gridgo-client#574).
    selectable: false,
    deliveryMinimumMet: false,
    unavailabilityReason: "express_delivery_minimum_not_met",
  });
  const read = { ...printersRead([cheap]), expressDeliveryMinimumMinor: 5000 };
  seedWhoPrints({ printVersion: 2, printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);
  fireEvent.press(screen.getByRole("button", { name: "Go back and add pages" }));
  expect(useExpress.getState()).toMatchObject({ step: "preview", previewView: "settings" });
});
