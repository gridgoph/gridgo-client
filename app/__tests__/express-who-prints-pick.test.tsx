import { fireEvent, screen, waitFor } from "@testing-library/react-native";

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

// gridgo-client#478 (1A336F51). One test: a pin tap, then Review order.
it("a pin opens the shop's card, and Review order takes that shop on to Pay", async () => {
  const shop = printerCard({
    supplierId: "shop_b",
    name: "Sample Print Hub",
    distanceMeters: 240,
    walkingTimeMinutes: 3,
    jobsAhead: 1,
    rating: { average: 4.8, count: 32 },
    readyAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    price: { totalMinor: 4350, printedPages: 12, perPageMinor: 300, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 4350, totalMinor: 4350 } as ExpressShop["quote"],
  });
  const read = printersRead([shop]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_b" }) } });
  expect(await screen.findByText("Sample Print Hub")).toBeTruthy();
  expect(screen.getByText("SP")).toBeTruthy();
  expect(screen.getByText("Verified shop")).toBeTruthy();
  expect(screen.getByText(/^250 m · 3 min walk · 1 in line · ready in ~1\d min$/)).toBeTruthy();
  expect(screen.getByText("₱43.50")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Review order" }));
  await waitFor(() => expect(useExpress.getState()).toMatchObject({ supplierId: "shop_b", step: "pay", fareLimit: null }));
});
