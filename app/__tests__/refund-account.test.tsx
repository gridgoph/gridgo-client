import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import RefundAccountScreen from "@/app/order/refund-account";
import { getOrder, getRefund, replaceRefundDestination } from "@/lib/api";
import { refund, refundOrder } from "@/test/refundFixtures";
import { useRefundDraft } from "@/store/refundDraft";
import { renderScreen } from "@/test/renderScreen";

const mockDismissTo = jest.fn();
let mockParams: { orderId?: string; refundId?: string };

beforeEach(() => {
  jest.clearAllMocks();
  useRefundDraft.getState().reset();
  mockParams = { refundId: "refund_1" };
});

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]),
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ dismissTo: mockDismissTo }),
}));

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getRefund: jest.fn(), getOrder: jest.fn(), replaceRefundDestination: jest.fn() }));

it("asks for a first QR without suggesting Operations has an earlier one", async () => {
  jest.mocked(getRefund).mockResolvedValue(refund({ destination: null }));
  await renderScreen(<RefundAccountScreen />);
  expect(await screen.findByText("Add your receiving account")).toBeTruthy();
  expect(screen.queryByText(/The old QR/)).toBeNull();
});

it("still explains what happens to a QR being replaced", async () => {
  jest.mocked(getRefund).mockResolvedValue(refund());
  await renderScreen(<RefundAccountScreen />);
  expect(await screen.findByText("Change your receiving account")).toBeTruthy();
  expect(screen.getByText(/The old QR is kept on the record/)).toBeTruthy();
});

it("never requests an unspecified refund", async () => {
  mockParams = {};
  await renderScreen(<RefundAccountScreen />);
  expect(screen.getByRole("button", { name: "Go to Orders" })).toBeEnabled();
  expect(getRefund).not.toHaveBeenCalled();
});

it("does not show one order's account under a different order", async () => {
  mockParams.orderId = "wrong";
  jest.mocked(getRefund).mockResolvedValue(refund());
  await renderScreen(<RefundAccountScreen />);
  expect(await screen.findByText("Refund unavailable")).toBeOnTheScreen();
  expect(screen.queryByText("Upload receiving QR")).toBeNull();
});

it("keeps a locked transfer out of the destination form", async () => {
  jest.mocked(getRefund).mockResolvedValue(refund({ status: "payment_in_progress" }));
  await renderScreen(<RefundAccountScreen />);
  expect(await screen.findByText("Receiving account locked")).toBeOnTheScreen();
  expect(screen.queryByText("Upload receiving QR")).toBeNull();
});

it("skips the receiving account for an automatic shop failure voucher remedy", async () => {
  jest.mocked(getOrder).mockResolvedValue(refundOrder({
    state: "cancelled",
    heldPayment: { status: "refund_pending", releaseDueAt: null, releasedAt: null, releasedBy: null },
  }));
  jest.mocked(getRefund).mockResolvedValue(refund({
    kind: "cancellation",
    noCashSettlementEligible: true,
    reason: "The shop could not fulfil this order. Return the full verified collection.",
  }));
  await renderScreen(<RefundAccountScreen />);
  expect(await screen.findByText("No QR needed")).toBeOnTheScreen();
  expect(screen.queryByText("Upload receiving QR")).toBeNull();
});

it("keeps an ordinary editable voucher request available", async () => {
  jest.mocked(getOrder).mockResolvedValue(refundOrder());
  jest.mocked(getRefund).mockResolvedValue(refund({ noCashSettlementEligible: true }));
  await renderScreen(<RefundAccountScreen />);
  expect(await screen.findByText("Upload receiving QR")).toBeOnTheScreen();
});

it("names the destination before sending a single versioned change and returns to that exact refund", async () => {
  jest.mocked(getRefund).mockResolvedValue(refund({ version: 3 }));
  jest.mocked(replaceRefundDestination).mockResolvedValue(refund({ version: 4 }));
  useRefundDraft.setState({
    scope: "account:refund_1",
    provider: "bank",
    qr: { phase: "stored", key: "q1", fileId: "qa_receiving", fileName: "qa.png", localUri: null, progress: 1, error: null },
    accountName: "  Ana Santos  ",
    ownershipConfirmed: true,
  });
  await renderScreen(<RefundAccountScreen />);
  expect(await screen.findByRole("button", { name: "Wallet or bank", value: { text: "Bank" } })).toBeEnabled();
  await fireEvent.press(screen.getByRole("button", { name: "Use this account" }));
  expect(await screen.findByText(/Bank · Ana Santos/)).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Not yet" })).toBeEnabled();
  expect(replaceRefundDestination).not.toHaveBeenCalled();
  await fireEvent.press(screen.getAllByRole("button", { name: "Use this account" }).at(-1)!);
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith({
    pathname: "/order/refund", params: { orderId: "ord_refund_1", refundId: "refund_1" },
  }));
  expect(replaceRefundDestination).toHaveBeenCalledTimes(1);
  expect(replaceRefundDestination).toHaveBeenCalledWith("refund_1", {
    qrFileId: "qa_receiving", expectedVersion: 3, accountName: "Ana Santos", provider: "bank", ownershipConfirmed: true,
  }, expect.any(String));
  expect(useRefundDraft.getState().qr).toBeNull();
});
