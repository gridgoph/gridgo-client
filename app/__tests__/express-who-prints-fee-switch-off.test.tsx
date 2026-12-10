import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import type { ExpressShop } from "@/lib/api";
import { EXPRESS_SERVICE_FEE_LABEL } from "@/lib/serviceFee";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

// 7AF18935 (gridgo-client#534): production keeps Operations' client fee switch
// off, and the shop card read "₱6 total / ₱1/page" with nothing between.
// Express names GRIDGO's fee whatever that switch says (captain, 10 Dec 2026).
it("with the client fee switch off, a tapped shop's card still says how its total is made up", async () => {
  setServiceFeeSwitch(false);
  const shop = printerCard({
    supplierId: "shop_b",
    name: "Sample Print Hub",
    price: { totalMinor: 600, printedPages: 1, perPageMinor: 100, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 600, totalMinor: 600, printingMinor: 100, gridgoFeeMinor: 500 } as ExpressShop["quote"],
  });
  const read = printersRead([shop]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_b" }) } });
  expect(await screen.findByText("Sample Print Hub")).toBeTruthy();
  expect(screen.getByText("₱1/page · shop price")).toBeTruthy();
  // 1 page × ₱1 + GRIDGO's ₱5 = the ₱6 total.
  expect(screen.getByText("1 page × ₱1 · shop price")).toBeTruthy();
  expect(screen.getByText(EXPRESS_SERVICE_FEE_LABEL)).toBeTruthy();
  expect(screen.getByRole("button", { name: `${EXPRESS_SERVICE_FEE_LABEL}, ₱5` })).toBeTruthy();
});
