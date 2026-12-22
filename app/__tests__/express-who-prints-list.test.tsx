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

// Dev end-to-end run, 6 Dec (shots 017–020): the panel under the map said
// "1 printer…" and listed nobody until a pin was tapped. One test: one press.
it("lists the printers in the panel, and a row opens that shop's card", async () => {
  const shop = printerCard({
    supplierId: "shop_b",
    name: "Sample Print Hub",
    price: { totalMinor: 4350, printedPages: 12, perPageMinor: 300, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 4350, totalMinor: 4350 } as ExpressShop["quote"],
  });
  const read = printersRead([shop]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);

  const row = await screen.findByRole("button", { name: /^Sample Print Hub, ₱43\.50 total/ });
  expect(screen.queryByRole("button", { name: "Review order" })).toBeNull();
  await fireEvent.press(row);
  expect(await screen.findByRole("button", { name: "Review order" })).toBeTruthy();
});
