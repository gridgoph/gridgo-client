import { screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import type * as api from "@/lib/api";
import { acceptFirstOrder, FIXED_NOW, SHOP_B, seedRequest } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

// Review of #568 (C7): GRIDGO refuses to cancel a request with a confirmed
// payment (409 express_cancel_unavailable), so the second waiting panel
// (attempt 2+) offers GRIDGO support instead of Cancel. No presses here.
it("offers Message GRIDGO, never Cancel, while a paid request moves on", async () => {
  seedRequest();
  const previous = acceptFirstOrder({ state: "cancelled" }, { events: [{ state: "declined", at: "" }] });
  const order = acceptFirstOrder(
    {
      id: "order_2",
      supplierId: SHOP_B.supplierId,
      payments: { initial: { status: "confirmed", amountMinor: 4350, method: "qr_manual" } },
    } as Partial<api.Order>,
    {
      currentSupplierId: SHOP_B.supplierId,
      request: { requestId: "order_1", attempt: 2, previousOrderId: "order_1", nextOrderId: null, shopInRound: 2, shopsPerRound: 3 },
    },
  );
  await renderScreen(
    <AcceptFirstScreen order={order} previous={previous} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />,
  );
  expect(screen.getByText(`Asking ${SHOP_B.name}`)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  expect(screen.getByRole("button", { name: "Message GRIDGO" })).toBeTruthy();
});
