import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import type { ExpressShop } from "@/lib/api";
import { parseShopRatings } from "@/lib/shopRatings";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  getShopRatings: jest.fn(),
}));

// 18CA1296, 5: the stars on the shop card open its ratings over the map; the chips stay.
it("the card's stars open the shop's ratings, and Send to the shop takes it on to Pay", async () => {
  jest.mocked(api.getShopRatings).mockResolvedValue(
    parseShopRatings({ summary: { average: 4.8, count: 32, starBars: [{ stars: 5, count: 30 }, { stars: 4, count: 2 }], jobsAhead: 1 } }),
  );
  const shop = printerCard({
    supplierId: "shop_b",
    name: "Sample Print Hub",
    rating: { average: 4.8, count: 32 },
    price: { totalMinor: 4350, printedPages: 12, perPageMinor: 300, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 4350, totalMinor: 4350 } as ExpressShop["quote"],
  });
  const read = printersRead([shop]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_b" }) } });
  fireEvent.press(await screen.findByRole("button", { name: "4.8 stars, 32 ratings. See ratings" }));
  expect(await screen.findByText("32 ratings")).toBeTruthy();
  expect(screen.getByLabelText("GRIDGO queue 1 ahead")).toBeTruthy();
  // Header chips stay over the map.
  expect(screen.getByRole("checkbox", { name: "Verified" })).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Send to Sample Print Hub" }));
  await waitFor(() => expect(useExpress.getState()).toMatchObject({ supplierId: "shop_b", step: "pay" }));
});
