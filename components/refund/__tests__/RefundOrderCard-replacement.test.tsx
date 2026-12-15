import { screen } from "@testing-library/react-native";

import { RefundOrderCard } from "@/components/refund/RefundOrderCard";
import type { Refund } from "@/lib/api";
import { acceptFirstExpress } from "@/test/acceptFirstFixtures";
import { refund, refundOrder } from "@/test/refundFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));

const NOTE = "The assigned shop could not take the replacement file. Return the verified collection before asking another shop.";
const order = (amountMinor: number) =>
  refundOrder({
    state: "cancelled",
    expressOrder: acceptFirstExpress({ fileReplacement: {
      changesLeft: 1, locked: false, pending: null, latest: { id: "replacement", shopAnswer: "declined" },
      refund: { id: "refund_1", status: "owed", amountMinor },
    } }),
  });
const raised = (overrides: Partial<Refund> = {}) =>
  refund({ reason: NOTE, destination: null, history: [{ kind: "requested", reason: NOTE, at: "2026-09-28T10:00:00+08:00" }], ...overrides });

/* Order details is one tap from the Express cancellation screen (re-review finding 1). */
it("says a voucher-only replacement refund moves no money, on the order details card", async () => {
  await renderScreen(<RefundOrderCard refund={raised({ noCashSettlementEligible: true })} order={order(0)} onOpen={jest.fn()} />);
  expect(screen.getByText("Your order is cancelled")).toBeTruthy();
  expect(screen.getByText(/You paid with a voucher, so no money is sent back/)).toBeTruthy();
  expect(screen.queryByText(/paused|Add your receiving QR/)).toBeNull();
  expect(screen.queryByLabelText(/Refund stage/)).toBeNull();
});

it("says GRIDGO raised a cash replacement refund, never that the job is paused", async () => {
  await renderScreen(<RefundOrderCard refund={raised()} order={order(4350)} onOpen={jest.fn()} />);
  expect(screen.getByText("GRIDGO is returning ₱43.50")).toBeTruthy();
  expect(screen.queryByText(/paused/)).toBeNull();
  expect(screen.getByLabelText("Refund stage 1 of 4: Requested")).toBeTruthy();
});

it("draws a settled voucher remedy as completed, with no Sent stop", async () => {
  const settlement = { id: "s", principalMinor: 0, feeMinor: 0, deliveryMinor: 0, totalMinor: 0, disposition: "cancelled",
    reason: "", approvedAt: "2026-09-28T11:00:00+08:00", noCashSettlement: true };
  await renderScreen(<RefundOrderCard refund={raised({ status: "paid", settlement })} order={order(0)} onOpen={jest.fn()} />);
  expect(screen.getByText("Refund completed. No money was sent")).toBeTruthy();
  expect(screen.queryByLabelText(/Refund stage .*Sent/)).toBeNull();
});
