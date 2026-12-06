import { render, screen } from "@testing-library/react-native";

import { OrderCard } from "@/components/OrderCard";
import { SHOP_RECOVERY_HEADLINE } from "@/lib/shopRecovery";
import { REFUND_CHOSEN, shopCancelledExpressOrder } from "@/test/expressShopRecovery";

// Finding N1: the Orders row for an Express job the shop cancelled said "Paused" over its old ready time.
it("says the shop could not take the job instead of a ready time", async () => {
  await render(<OrderCard order={shopCancelledExpressOrder()} onPress={() => undefined} />);
  expect(screen.getByText("Paused")).toBeTruthy();
  expect(screen.getByText(SHOP_RECOVERY_HEADLINE)).toBeTruthy();
  expect(screen.queryByText(/^Ready/)).toBeNull();
});

it("keeps the ready time on the same job while the shop is printing", async () => {
  await render(<OrderCard order={shopCancelledExpressOrder(null)} onPress={() => undefined} />);
  expect(screen.queryByText(SHOP_RECOVERY_HEADLINE)).toBeNull();
  expect(screen.getByText(/^Ready/)).toBeTruthy();
});

// Review of #562 (P1 1): a chosen refund keeps the row out of fulfilment.
it("keeps the old ready time off once the client chose the refund", async () => {
  await render(<OrderCard order={shopCancelledExpressOrder(REFUND_CHOSEN)} onPress={() => undefined} />);
  expect(screen.getByText(SHOP_RECOVERY_HEADLINE)).toBeTruthy();
  expect(screen.queryByText(/^Ready/)).toBeNull();
});

// Review of #562: a shop-cancel refund on a job the API still marks ready never reads "Ready for pickup".
it("chips a requested refund rather than the fulfilment state", async () => {
  await render(
    <OrderCard order={shopCancelledExpressOrder(REFUND_CHOSEN, { state: "ready_for_dispatch", refundHold: true } as never)} onPress={() => undefined} />,
  );
  expect(screen.getByText("Refund requested")).toBeTruthy();
  expect(screen.queryByText("Ready for pickup")).toBeNull();
  expect(screen.getByText(SHOP_RECOVERY_HEADLINE)).toBeTruthy();
});
