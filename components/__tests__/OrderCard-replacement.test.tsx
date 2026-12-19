import { render, screen } from "@testing-library/react-native";

import { OrderCard } from "@/components/OrderCard";
import type { Order } from "@/lib/api";
import { acceptFirstOrder } from "@/test/acceptFirstFixtures";

// UI/UX re-check of #539 (N2): the Orders list must not call a cancelled-by-refusal order paid and on its way.
it("reads a refused replacement order as cancelled with a refund in progress", async () => {
  const order = acceptFirstOrder(
    {
      state: "payment_authorized",
      title: "Documents",
      paymentStatus: "downpayment_confirmed",
      promiseBy: "2026-12-07T03:30:00.000Z",
      downpaymentPercent: 100,
      balanceMinor: 0,
    } as Partial<Order>,
    {
      status: "accepted",
      fileReplacement: {
        changesLeft: 1, locked: false, pending: null,
        latest: { id: "replace", shopAnswer: "declined" },
        refund: { id: "refund_1", status: "owed", amountMinor: 3250 },
      },
    },
  );
  await render(<OrderCard order={order} onPress={() => undefined} />);
  expect(screen.getByText("Cancelled · refund in progress")).toBeTruthy();
  expect(screen.getByText("Refund in progress")).toBeTruthy();
  expect(screen.queryByText(/Paid in full|Payment confirmed|^Ready/)).toBeNull();
});

it("says beside the price that cash is still to be paid", async () => {
  const order = acceptFirstOrder({ state: "payment_authorized", paymentStatus: "cash_due", balanceMinor: 0, totalMinor: 3250 } as Partial<Order>, { status: "accepted" });
  await render(<OrderCard order={order} onPress={() => undefined} />);
  expect(screen.getByText("Cash not paid yet")).toBeTruthy();
  expect(screen.queryByText("Payment update")).toBeNull();
});
