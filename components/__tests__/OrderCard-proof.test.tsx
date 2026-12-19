import { fireEvent, render, screen } from "@testing-library/react-native";

import { OrderCard } from "@/components/OrderCard";
import type { Order } from "@/lib/api";
import { READY_TIME_EXPLANATION } from "@/lib/readyTime";

const PROMISE = new Date(Date.now() + 24 * 3_600_000).toISOString();

function sampleOrder(partial: Partial<Order> = {}): Order {
  return {
    id: "8a34d9a3-500f-4000-8000-000000000001",
    clientId: "user_1",
    supplierId: "user_shop",
    riderId: null,
    state: "issue_window_open",
    productId: "prod_flyers",
    title: "Event flyers, A5, 200 pcs",
    quantity: 1,
    size: "A5",
    material: "",
    deadline: null,
    address: "Bajada",
    zone: "davao_central",
    subtotalMinor: 50000,
    deliveryFeeMinor: 1500,
    totalMinor: 51500,
    downpaymentMinor: 51500,
    balanceMinor: 0,
    downpaymentPercent: 100,
    paymentMethod: "qr_manual",
    paymentStatus: "paid",
    promisedDate: null,
    promiseBy: PROMISE,
    artworkName: null,
    createdAt: "2026-10-17T00:00:00.000Z",
    updatedAt: "2026-10-18T05:59:00.000Z",
    timeline: [],
    ...partial,
  };
}

describe("OrderCard Proof variants", () => {
  it("draws the waiting-on-you job on a ProofTicket with total and payment line", async () => {
    await render(
      <OrderCard
        order={sampleOrder()}
        variant="ticket"
        showReadyExplanation={false}
        onPress={() => undefined}
      />,
    );

    expect(screen.getByTestId("order-card-ticket")).toBeTruthy();
    expect(screen.getByText("Check your delivery")).toBeTruthy();
    expect(screen.getByText("Event flyers, A5, 200 pcs")).toBeTruthy();
    expect(screen.getByText("₱515.00")).toBeTruthy();
    expect(screen.getByText("Paid in full")).toBeTruthy();
  });

  it("draws other jobs as hairline rows and omits repeated ready-time note when requested", async () => {
    const onReorder = jest.fn();
    await render(
      <OrderCard
        order={sampleOrder({ state: "production", title: "Sintra Board Printing", totalMinor: 9025 })}
        variant="row"
        divided
        showReadyExplanation={false}
        onPress={() => undefined}
        onReorder={onReorder}
      />,
    );

    expect(screen.getByTestId("order-card-row")).toBeTruthy();
    expect(screen.getByText("Sintra Board Printing")).toBeTruthy();
    expect(screen.getByText("₱90.25")).toBeTruthy();
    expect(screen.queryByText(READY_TIME_EXPLANATION)).toBeNull();
    fireEvent.press(screen.getByLabelText("Reorder Sintra Board Printing"));
    expect(onReorder).toHaveBeenCalledTimes(1);
  });
});
