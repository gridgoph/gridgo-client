import { render, screen } from "@testing-library/react-native";

import { HomeActionRow, HomeJobRow } from "@/components/HomeRow";
import { REFUND_CHOSEN, REFUND_SENT, shopCancelledExpressOrder } from "@/test/expressShopRecovery";

// Review of #562: Home's rows draw the same chip as Orders; a shop-cancel refund is never "Ready for pickup".
it("heads the action row with the requested refund", async () => {
  await render(<HomeActionRow order={shopCancelledExpressOrder(REFUND_CHOSEN, { state: "ready_for_dispatch", refundHold: true } as never)} onPress={() => undefined} />);
  expect(screen.getByText("Refund requested")).toBeTruthy();
  expect(screen.queryByText("Ready for pickup")).toBeNull();
});

it("labels the job row refunded once it is sent", async () => {
  await render(<HomeJobRow order={shopCancelledExpressOrder(REFUND_SENT, { state: "production" } as never)} onPress={() => undefined} />);
  expect(screen.getAllByText(/Refunded/).length).toBeGreaterThan(0);
  expect(screen.queryByText("In production")).toBeNull();
});
