import { screen } from "@testing-library/react-native";

import RefundScreen from "@/app/order/refund";
import type { Refund, RefundSettlement } from "@/lib/api";
import { acceptFirstExpress } from "@/test/acceptFirstFixtures";
import { refund, refundOrder } from "@/test/refundFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ orderId: "ord_refund_1" }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    getOrder: jest.fn(),
    listOrderRefunds: jest.fn(),
    getFile: jest.fn(async (fileId: string) => ({ fileId, detectedContentType: "image/png", purpose: "refund_qr" })),
    getFileDownloadUrl: jest.fn(async (fileId: string) => ({ fileId, url: `https://files.test/${fileId}`, expiresAt: "", expiresInSeconds: 60 })),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const SERVER_NOTE = "The assigned shop could not take the replacement file. Return the verified collection before asking another shop.";

function replacementOrder(amountMinor: number) {
  return refundOrder({
    state: "cancelled",
    expressOrder: acceptFirstExpress({ fileReplacement: {
      changesLeft: 1, locked: false, pending: null, latest: { id: "replacement", shopAnswer: "declined" },
      refund: { id: "refund_1", status: "owed", amountMinor },
    } }),
  });
}

/** The refund exactly as gridgo-api raises it for a refused replacement. */
function raised(overrides: Partial<Refund> = {}): Refund {
  return refund({
    reason: SERVER_NOTE,
    destination: null,
    beforeProduction: true,
    history: [{ kind: "requested", reason: SERVER_NOTE, at: "2026-09-28T10:00:00+08:00" }],
    ...overrides,
  });
}

const settled = (totalMinor: number, noCashSettlement: boolean): RefundSettlement => ({
  id: "settle_1", principalMinor: totalMinor, feeMinor: 0, deliveryMinor: 0, totalMinor,
  disposition: "cancelled", reason: "", approvedAt: "2026-09-28T11:00:00+08:00", noCashSettlement,
});

it("never shows GRIDGO's working note, a request the client made, or Withdraw on a replacement refund", async () => {
  api.getOrder.mockResolvedValue(replacementOrder(4350));
  api.listOrderRefunds.mockResolvedValue([raised()]);
  await renderScreen(<RefundScreen />);
  expect(await screen.findByText("GRIDGO is returning ₱43.50")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add receiving QR" })).toBeTruthy();
  expect(screen.queryByText(/Return the verified collection/)).toBeNull();
  expect(screen.queryByText(/You asked for a refund|The job is paused/)).toBeNull();
  expect(screen.getByText("Order cancelled · refund started")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Withdraw request" })).toBeNull();
});

it("describes the voucher remedy on a voucher-only replacement refund and asks for no QR", async () => {
  api.getOrder.mockResolvedValue(replacementOrder(0));
  api.listOrderRefunds.mockResolvedValue([raised({ noCashSettlementEligible: true })]);
  await renderScreen(<RefundScreen />);
  expect(await screen.findByText("Your order is cancelled")).toBeTruthy();
  expect(screen.getByText(/You paid with a voucher, so no money is sent back/)).toBeTruthy();
  expect(screen.queryByText(/₱0\.00/)).toBeNull();
  expect(screen.queryByText("YOUR RECEIVING ACCOUNT")).toBeNull();
  expect(screen.queryByRole("button", { name: "Add receiving QR" })).toBeNull();
});

it("completes a no-cash settlement without claiming a transfer", async () => {
  api.getOrder.mockResolvedValue(replacementOrder(0));
  api.listOrderRefunds.mockResolvedValue([raised({ status: "paid", settlement: settled(0, true) })]);
  await renderScreen(<RefundScreen />);
  expect(await screen.findByText("Refund completed. No money was sent")).toBeTruthy();
  expect(screen.queryByText(/was sent to/)).toBeNull();
  expect(screen.queryByText("YOUR RECEIVING ACCOUNT")).toBeNull();
  // No transfer happened, so no rail may mark or announce a Sent stop (re-review finding 1).
  expect(screen.queryByLabelText(/Refund stage .*Sent/)).toBeNull();
  expect(screen.queryByText("Sent")).toBeNull();
  // A voucher remedy is a voucher given, never a ₱0.00 partial refund for shop work (UX re-check N8, N9).
  expect(screen.getByText("Paid with a voucher, so there was no cash to return.")).toBeTruthy();
  expect(screen.queryByText(/Partial refund|₱0\.00|shop had already done/)).toBeNull();
  expect(screen.queryByText(/started a full refund/)).toBeNull();
});

/* Rollout scoping (re-review finding 2): an ordinary voucher refund keeps today's screen. */
it("leaves an ordinary voucher refund with no replacement record exactly as before", async () => {
  api.getOrder.mockResolvedValue(refundOrder());
  api.listOrderRefunds.mockResolvedValue([refund({ destination: null, noCashSettlementEligible: true })]);
  await renderScreen(<RefundScreen />);
  expect(await screen.findByText("Your refund request is with Operations")).toBeTruthy();
  expect(screen.getByText("YOUR RECEIVING ACCOUNT")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add receiving QR" })).toBeTruthy();
});

it("keeps the ordinary paid headline for a settled voucher refund with no replacement record", async () => {
  api.getOrder.mockResolvedValue(refundOrder());
  api.listOrderRefunds.mockResolvedValue([refund({ status: "paid", settlement: settled(0, true) })]);
  await renderScreen(<RefundScreen />);
  expect(await screen.findByText(/was sent to your GCash account$/)).toBeTruthy();
  expect(screen.getByLabelText("Refund stage 4 of 4: Sent")).toBeTruthy();
});

it("still says a cash refund was sent once Operations records the transfer", async () => {
  api.getOrder.mockResolvedValue(replacementOrder(4350));
  api.listOrderRefunds.mockResolvedValue([raised({
    status: "paid",
    destination: { provider: "gcash", accountName: "Ana Santos", qrFileId: "file_client_qr", ownershipConfirmed: true, revision: 1 },
    settlement: settled(4350, false),
  })]);
  await renderScreen(<RefundScreen />);
  expect(await screen.findByText("₱43.50 was sent to your GCash account")).toBeTruthy();
  expect(screen.getByText("YOUR RECEIVING ACCOUNT")).toBeTruthy();
});

it("offers the receiving QR without a withdrawal for an automatic shop failure refund", async () => {
  const reason = "The shop could not fulfil this order. Return the full verified collection.";
  api.getOrder.mockResolvedValue(refundOrder({
    heldPayment: { status: "refund_pending", releaseDueAt: null, releasedAt: null, releasedBy: null },
  }));
  api.listOrderRefunds.mockResolvedValue([raised({ reason })]);
  await renderScreen(<RefundScreen />);
  expect(await screen.findByText("GRIDGO started a full refund")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add receiving QR" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Withdraw request" })).toBeNull();
  expect(screen.queryByText(reason)).toBeNull();
});
