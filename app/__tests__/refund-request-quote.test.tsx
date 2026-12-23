import { fireEvent, screen } from "@testing-library/react-native";

import RefundRequestScreen from "@/app/order/refund-request";
import { ApiError } from "@/lib/api";
import { useRefundDraft } from "@/store/refundDraft";
import { cancellationQuote } from "@/test/cancellationQuote";
import { refund, refundOrder } from "@/test/refundFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ orderId: "ord_refund_1" }),
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    getOrder: jest.fn(),
    listOrderRefunds: jest.fn(),
    requestRefund: jest.fn(),
    getCancellationQuote: jest.fn(),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

beforeEach(() => {
  useRefundDraft.getState().reset();
  api.getOrder.mockResolvedValue(refundOrder());
  api.listOrderRefunds.mockResolvedValue([]);
});

it("shows the exact amount a cancellation returns after printing starts, before anything is sent", async () => {
  setServiceFeeSwitch(true);
  api.getCancellationQuote.mockResolvedValue(cancellationQuote());
  await renderScreen(<RefundRequestScreen />);

  expect(await screen.findByText("You get back ₱710.00")).toBeTruthy();
  expect(api.getCancellationQuote).toHaveBeenCalledWith("ord_refund_1");
  expect(screen.getByText(/excludes completed work/)).toBeTruthy();
  expect(screen.queryByText("₱660.00")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Refund breakdown" }));
  expect(screen.getByText("Partial refund · ₱710.00 of ₱1,150.00 paid")).toBeTruthy();
  // Printing carries the returned fee inside it: ₱600 + ₱60.
  expect(screen.getByText("₱660.00")).toBeTruthy();
  expect(screen.getByText("₱50.00")).toBeTruthy();
  expect(screen.getByText("Service fee · 10%")).toBeTruthy();
  expect(screen.queryByText("₱60.00")).toBeNull();
  expect(api.requestRefund).not.toHaveBeenCalled();
});

it("still lets a cancellation go when Operations must work the amount out, without inventing one", async () => {
  api.getCancellationQuote.mockRejectedValue(new ApiError(409, { error: "cancellation_manual_review_required" }));
  await renderScreen(<RefundRequestScreen />);

  expect(await screen.findByText("Refund review")).toBeTruthy();
  expect(screen.getByText(/shares the amount before approval/)).toBeTruthy();
  expect(screen.queryByText(/You get back/)).toBeNull();
  // Only the reason and account are still missing — the refusal does not block it.
  await fireEvent.changeText(screen.getByLabelText("Tell Operations what happened"), "Our event has been postponed.");
  await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
  expect(screen.getByText("Upload receiving QR")).toBeTruthy();
});

it("blocks a cancellation the platform refuses, in plain words", async () => {
  api.getCancellationQuote.mockRejectedValue(new ApiError(409, { error: "refund_no_available_funds" }));
  await renderScreen(<RefundRequestScreen />);

  expect(await screen.findByText("Cancellation unavailable")).toBeTruthy();
  expect(screen.getByText(/nothing to refund/)).toBeTruthy();
  expect(screen.getByText("Back to the order")).toBeTruthy();
  expect(screen.queryByText("Add a photo")).toBeNull();
  expect(screen.queryByText("Upload receiving QR")).toBeNull();
  expect(screen.queryByText("Send refund request")).toBeNull();
});

it("rechecks a pending payment before taking any personal details", async () => {
  api.getCancellationQuote
    .mockRejectedValueOnce(new ApiError(409, { error: "refund_collection_reconciliation_required" }))
    .mockResolvedValueOnce(cancellationQuote());
  await renderScreen(<RefundRequestScreen />);
  expect(await screen.findByText("Checking payment")).toBeTruthy();
  expect(screen.queryByLabelText("Tell Operations what happened")).toBeNull();
  expect(screen.queryByText("Continue")).toBeNull();
  await fireEvent.press(screen.getByText("Check again"));
  expect(await screen.findByText("You get back ₱710.00")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
});

it("requires a failed photo to be retried or removed before moving on", async () => {
  api.getCancellationQuote.mockResolvedValue(cancellationQuote());
  useRefundDraft.setState({
    scope: "request:ord_refund_1",
    reason: "We no longer need this order.",
    evidence: [{ key: "one", phase: "failed", fileName: "sample.jpg", fileId: null, localUri: null, progress: null, error: "Photo failed" }],
  });
  await renderScreen(<RefundRequestScreen />);
  expect(await screen.findByRole("button", { name: "Continue" })).toBeDisabled();
  await fireEvent.press(screen.getByRole("button", { name: "Remove photo 1" }));
  expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
});

it("sends an order issue without a cancellation token, even after seeing a quote", async () => {
  api.getCancellationQuote.mockResolvedValue(cancellationQuote());
  api.requestRefund.mockResolvedValue(refund());
  useRefundDraft.setState({
    scope: "request:ord_refund_1",
    reason: "We received the wrong color.",
    qr: { key: "qr", phase: "stored", fileName: "qr.png", fileId: "file_qr", localUri: null, progress: 1, error: null },
    accountName: "Ana Santos",
    provider: "gcash",
    ownershipConfirmed: true,
  });
  await renderScreen(<RefundRequestScreen />);
  expect(await screen.findByText("You get back ₱710.00")).toBeTruthy();
  await fireEvent.press(screen.getByRole("radio", { name: "Order issue" }));
  expect(screen.queryByText(/You get back/)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
  await fireEvent.press(screen.getByRole("button", { name: "Send refund request" }));
  await fireEvent.press(await screen.findByText("Send request"));
  expect(api.requestRefund).toHaveBeenCalledTimes(1);
  const body = api.requestRefund.mock.calls[0][1];
  expect(body.kind).toBe("complaint");
  expect(body).not.toHaveProperty("cancellationQuoteToken");
});
