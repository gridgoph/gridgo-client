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

describe("Orders list", () => {
  it("shows the real products and a single review state when only the initial installment is returned", async () => {
    const order = sampleOrder({
      title: "Flyers",
      state: "initial_payment_review",
      paymentStatus: undefined,
      productionItems: [{ itemName: "Flyers" }, { itemName: "Document printing" }] as Order["productionItems"],
      payments: {
        initial: { method: "qr_manual", reference: null, submittedAt: null, confirmedAt: null, status: "pending_confirmation", amountMinor: 51500 },
      },
    });
    await render(<OrderCard order={order} variant="row" onPress={() => undefined} />);
    expect(screen.getByText("Flyers + Document printing")).toBeTruthy();
    expect(screen.getByText("2 items")).toBeTruthy();
    expect(screen.getByText("Checking your payment")).toBeTruthy();
    expect(screen.queryByText(/Nothing paid yet|Payment being checked|Paid in full/)).toBeNull();
  });

  it("shows the total and payment line for a job that needs you", async () => {
    await render(
      <OrderCard
        order={sampleOrder()}
        variant="row"
        needsAction
        showReadyExplanation={false}
        onPress={() => undefined}
      />,
    );

    expect(screen.getByTestId("order-card-row")).toBeTruthy();
    expect(screen.getByText("Check your delivery")).toBeTruthy();
    expect(screen.getByText("Event flyers, A5, 200 pcs")).toBeTruthy();
    expect(screen.getByText("₱515.00")).toBeTruthy();
    expect(screen.getByText("Paid in full")).toBeTruthy();
  });

  it("distinguishes a confirmed first payment from the outstanding installment and hides it on hold or refresh", async () => {
    const payment = { method: "qr_manual", reference: null, submittedAt: null, confirmedAt: null };
    const order = sampleOrder({
      state: "production",
      downpaymentPercent: 75,
      downpaymentMinor: 38625,
      balanceMinor: 12875,
      paymentStatus: "unpaid",
      payments: {
        initial: { ...payment, status: "confirmed", amountMinor: 38625 },
        final_online: { ...payment, status: "not_submitted", amountMinor: 12875 },
      },
    });
    const props = { variant: "row" as const, needsAction: true, order, onPress: jest.fn() };
    const view = await render(<OrderCard {...props} />);
    expect(screen.getByText("₱515.00")).toBeTruthy();
    expect(screen.getByText("Pay the final balance")).toBeTruthy();
    expect(screen.getByText("₱128.75")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Total ₱515.00.*Pay the final balance ₱128.75/ })).toBeTruthy();
    expect(screen.queryByText("Nothing paid yet")).toBeNull();
    await fireEvent.press(screen.getByText("₱128.75"));
    expect(props.onPress).toHaveBeenCalledTimes(1);
    await view.rerender(<OrderCard {...props} updating />);
    expect(screen.queryByText("₱128.75")).toBeNull();
    expect(screen.getByRole("button")).toBeDisabled();
    await view.rerender(<OrderCard {...props} order={{ ...order, refundHold: true }} />);
    expect(screen.queryByText("Pay the final balance")).toBeNull();
    expect(screen.queryByText("₱128.75")).toBeNull();
  });

  it("keeps reorder separate and omits repeated ready-time note when requested", async () => {
    const onReorder = jest.fn();
    await render(
      <OrderCard
        order={sampleOrder({ state: "production", title: "Sintra Board Printing", totalMinor: 9025 })}
        variant="row"
        showReadyExplanation={false}
        onPress={() => undefined}
        onReorder={onReorder}
      />,
    );

    expect(screen.getByTestId("order-card-row")).toBeTruthy();
    expect(screen.getByText("Sintra Board Printing")).toBeTruthy();
    expect(screen.getByText("₱90.25")).toBeTruthy();
    expect(screen.queryByText(READY_TIME_EXPLANATION)).toBeNull();
    await fireEvent.press(screen.getByLabelText("Reorder Sintra Board Printing"));
    expect(onReorder).toHaveBeenCalledTimes(1);
  });
});
