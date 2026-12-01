import { screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import type { ExpressPayOption } from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest, SHOP_A } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

const CASH: ExpressPayOption = { method: "cash_at_pickup", available: true, reason: null };

// Report 2F969819 item 5: the extra agreed in chat, in the total before paying (₱108 + ₱3 + fee ₱22.50).
it("shows the extra the shop added, marked added by shop, and the updated total", async () => {
  seedRequest();
  setServiceFeeSwitch(true);
  const order = acceptedOrder(
    [CASH, QR_OPTION],
    {
      money: {
        printingMinor: 10800,
        extrasMinor: 300,
        gridgoFeeMinor: 2250,
        feeRule: { minimumMinor: 500, rateBasisPoints: 2000, applied: "rate", roundTotalUpToMinor: 50 },
        deliveryFeeMinor: null,
        discountMinor: 0,
        totalMinor: 13350,
        printedPages: 36,
      },
      shopExtras: {
        version: 1,
        applied: true,
        printingMinor: 10800,
        extrasMinor: 300,
        totalMinor: 13350,
        items: [{ label: "Staple by set", quantity: 3, unitPriceMinor: 100, amountMinor: 300, addedBy: "shop", marker: "added by shop" }],
      },
    },
    { totalMinor: 13350 },
  );
  await renderScreen(<AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />);
  expect(screen.getByText(`${SHOP_A.name} accepted`)).toBeTruthy();
  expect(screen.getByText(/total updated with your extra$/i)).toBeTruthy();
  expect(screen.getByText("Printing · 36 pages × ₱3 · shop price")).toBeTruthy();
  expect(screen.getByText("Staple by set · 3 ×")).toBeTruthy();
  expect(screen.getByText("added by shop")).toBeTruthy();
  expect(screen.getByText("₱3")).toBeTruthy();
  expect(screen.getByText("₱22.50")).toBeTruthy();
  expect(screen.getAllByText("₱133.50").length).toBeGreaterThan(0);
});
