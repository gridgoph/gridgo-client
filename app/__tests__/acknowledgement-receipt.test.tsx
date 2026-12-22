import { cleanup, fireEvent, screen } from "@testing-library/react-native";

import AcknowledgementReceiptScreen from "@/app/order/acknowledgement-receipt";
import { ApiError } from "@/lib/api";
import { issuedReceipt } from "@/test/acknowledgementReceiptFixtures";
import { completedOrder } from "@/test/receivedOrder";
import { refundOrder } from "@/test/refundFixtures";
import { renderScreen } from "@/test/renderScreen";

let mockId: string | undefined;
const mockDismiss = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ dismissTo: mockDismiss }),
  useLocalSearchParams: () => ({ orderId: mockId }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getAcknowledgementReceipt: jest.fn(),
  getOrder: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

afterEach(async () => {
  await cleanup();
});

beforeEach(() => {
  jest.clearAllMocks();
  mockId = "ord_refund_1";
  api.getOrder.mockResolvedValue(completedOrder());
});

/*
  Render-only: every state the contract documents. The two presses (download
  and retry) have a file each — one press per test, see AGENTS.md.
*/

it("draws the issued receipt exactly as GRIDGO froze it, and never calls it official", async () => {
  api.getAcknowledgementReceipt.mockResolvedValue(issuedReceipt());
  await renderScreen(<AcknowledgementReceiptScreen />);

  expect(await screen.findByText("AR-0000000001")).toBeTruthy();
  expect(screen.getByText("Acknowledgement receipt")).toBeTruthy();
  expect(screen.getByText(/^This is not an official receipt\./)).toBeTruthy();
  expect(screen.queryByText(/^Official receipt/i)).toBeNull();

  // The facts: number, order, date in Davao time, who it was issued to.
  expect(screen.getByText("AR number")).toBeTruthy();
  expect(screen.getByText("Order number")).toBeTruthy();
  expect(screen.getByText("REFUND_1")).toBeTruthy();
  expect(screen.getByText("21 Oct 2026, 9:00 AM")).toBeTruthy();
  expect(screen.getByText("Maria Santos")).toBeTruthy();

  // Each line's stored subtotal, with its rate — or "not recorded", never a guess.
  expect(screen.getByText("Flyers")).toBeTruthy();
  expect(screen.getByText("Qty 100 · ₱55.06 each")).toBeTruthy();
  expect(screen.getByText("Event poster")).toBeTruthy();
  expect(screen.getByText("Qty 1 · Unit rate not recorded")).toBeTruthy();
  expect(screen.getAllByText("₱55.06")).toHaveLength(2);

  // Delivery always; rounding because it is not zero; no discount rows at zero.
  expect(screen.getByText("Delivery fee")).toBeTruthy();
  expect(screen.getByText("₱50.00")).toBeTruthy();
  expect(screen.getByText("Rounding adjustment")).toBeTruthy();
  expect(screen.getByText("−₱0.01")).toBeTruthy();
  expect(screen.queryByText("Organization discount")).toBeNull();
  expect(screen.queryByText("Voucher discount")).toBeNull();
  expect(screen.getByText("Grand total")).toBeTruthy();

  // The payment as recorded: a manual QR is not named as any wallet.
  expect(screen.getByText("PAYMENT AS RECORDED")).toBeTruthy();
  expect(screen.getByText("Digital · QR payment")).toBeTruthy();
  expect(screen.getByText("QR-REF-2026")).toBeTruthy();
  expect(screen.getAllByText("₱160.11")).toHaveLength(2);
  expect(screen.queryByText(/GCash|Maya|QR Ph/)).toBeNull();
  expect(screen.getByText("Paid at checkout. There is nothing to pay the rider.")).toBeTruthy();

  // GRIDGO's note, exactly as sent, and the way to keep a copy.
  expect(screen.getByText(issuedReceipt().note)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Download receipt (PDF)" })).toBeTruthy();
});

it("draws discounts, cash received and change only when GRIDGO recorded them", async () => {
  api.getAcknowledgementReceipt.mockResolvedValue(
    issuedReceipt({
      organizationDiscountMinor: 2500,
      voucherDiscountMinor: 1000,
      roundingAdjustmentMinor: 0,
      payments: [
        { code: "initial", type: "digital", method: "gcash", reference: null, amountMinor: 10000, amountReceivedMinor: null, changeMinor: null },
        { code: "final_cash", type: "cash", method: "cash", reference: null, amountMinor: 2511, amountReceivedMinor: 3000, changeMinor: 489 },
      ],
    }),
  );
  await renderScreen(<AcknowledgementReceiptScreen />);

  expect(await screen.findByText("Organization discount")).toBeTruthy();
  expect(screen.getByText("−₱25.00")).toBeTruthy();
  expect(screen.getByText("Voucher discount")).toBeTruthy();
  expect(screen.getByText("−₱10.00")).toBeTruthy();
  expect(screen.queryByText("Rounding adjustment")).toBeNull();
  expect(screen.getByText("Payment 1 of 2")).toBeTruthy();
  expect(screen.getByText("Payment 2 of 2")).toBeTruthy();
  expect(screen.getByText("Digital · GCash")).toBeTruthy();
  expect(screen.getAllByText("Not recorded")).toHaveLength(2);
  expect(screen.getByText("Amount received")).toBeTruthy();
  expect(screen.getByText("₱30.00")).toBeTruthy();
  expect(screen.getByText("Change")).toBeTruthy();
  expect(screen.getByText("₱4.89")).toBeTruthy();
});

it("says a collected cash order was paid to the rider, not at checkout", async () => {
  api.getOrder.mockResolvedValue(completedOrder({ cash: { method: "cash", status: "collected", version: 1 } }));
  api.getAcknowledgementReceipt.mockResolvedValue(
    issuedReceipt({
      payments: [{ code: "initial", type: "cash", method: "cash", reference: null, amountMinor: 16011, amountReceivedMinor: 20000, changeMinor: 3989 }],
    }),
  );
  await renderScreen(<AcknowledgementReceiptScreen />);

  expect(await screen.findByText("Paid in cash to the rider. There is nothing more to pay the rider.")).toBeTruthy();
  expect(screen.getByText(/what you paid the rider in cash\./)).toBeTruthy();
  expect(screen.queryByText(/at checkout/)).toBeNull();
});

it("names the shop group on a multi-shop order and says each part has its own receipt", async () => {
  api.getOrder.mockResolvedValue(
    completedOrder({ basketId: "bsk_1", groupLabel: "Shop B", deadline: "2026-10-24T10:00:00+08:00" }),
  );
  api.getAcknowledgementReceipt.mockResolvedValue(issuedReceipt({ arNumber: "AR-0000000012" }));
  await renderScreen(<AcknowledgementReceiptScreen />);

  expect(await screen.findByText("AR-0000000012")).toBeTruthy();
  expect(screen.getByText(/^SHOP B · /)).toBeTruthy();
  expect(
    screen.getByText(/Each part of a multi-shop order has its own acknowledgement receipt and number\. This one covers Shop B only\./),
  ).toBeTruthy();
});

it("still draws an issued receipt when the order itself does not load", async () => {
  api.getOrder.mockRejectedValue(new TypeError("Network request failed"));
  api.getAcknowledgementReceipt.mockResolvedValue(issuedReceipt());
  await renderScreen(<AcknowledgementReceiptScreen />);

  expect(await screen.findByText("AR-0000000001")).toBeTruthy();
  expect(screen.queryByText(/multi-shop/)).toBeNull();
});

it("says plainly that an order delivered before receipts began has none", async () => {
  api.getAcknowledgementReceipt.mockResolvedValue(null);
  await renderScreen(<AcknowledgementReceiptScreen />);

  expect(await screen.findByText("Delivered before receipts began")).toBeTruthy();
  expect(screen.getByText(/original order receipt is still available/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "View order receipt" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "View this order" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Download receipt (PDF)" })).toBeNull();
});

it("tells a pick-up client that collected orders get no acknowledgement receipt", async () => {
  api.getOrder.mockResolvedValue(completedOrder({ fulfillmentMode: "pickup" }));
  api.getAcknowledgementReceipt.mockResolvedValue(null);
  await renderScreen(<AcknowledgementReceiptScreen />);

  expect(await screen.findByText("Pickup order")).toBeTruthy();
  expect(screen.queryByText(/GRIDGO Office|what you paid/)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "View order receipt" }));
  expect(mockDismiss).toHaveBeenCalledWith({ pathname: "/order/receipt", params: { orderId: mockId } });
});

it("recovers an incomplete link without reading a private order", async () => {
  mockId = undefined;
  await renderScreen(<AcknowledgementReceiptScreen />);
  await fireEvent.press(screen.getByRole("button", { name: "Go to Orders" }));
  expect(mockDismiss).toHaveBeenCalledWith("/(tabs)/orders");
  expect(api.getOrder).not.toHaveBeenCalled();
  expect(api.getAcknowledgementReceipt).not.toHaveBeenCalled();
});

it("says the rider prepares it at the door while the order is on its way", async () => {
  api.getOrder.mockResolvedValue(refundOrder({ state: "out_for_delivery", riderId: "user_rider" }));
  api.getAcknowledgementReceipt.mockResolvedValue(null);
  await renderScreen(<AcknowledgementReceiptScreen />);

  expect(await screen.findByText("Not issued yet")).toBeTruthy();
  expect(screen.getByText(/Your rider prepares this receipt at your door/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "View order receipt" })).toBeNull();
});

it("says who may see the receipt when GRIDGO refuses, with a retry", async () => {
  api.getAcknowledgementReceipt.mockRejectedValue(new ApiError(403, { error: "forbidden" }));
  await renderScreen(<AcknowledgementReceiptScreen />);

  expect(await screen.findByText("Not your receipt")).toBeTruthy();
  expect(screen.getByText("Only the account that placed this order can see its acknowledgement receipt.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
});

it("fails honestly when neither the receipt nor the order loads", async () => {
  api.getOrder.mockRejectedValue(new ApiError(404, { error: "order_not_found" }));
  api.getAcknowledgementReceipt.mockResolvedValue(null);
  await renderScreen(<AcknowledgementReceiptScreen />);

  expect(await screen.findByText("Order not found")).toBeTruthy();
  expect(screen.queryByText("Delivered before receipts began")).toBeNull();
});

/*
  Astra QA, 19 Dec (order 99AB-6CD5-356F): a receipt signed on the rider's phone still
  said "The paper copy from your rider is the one you both sign" and promised blank
  paper signature lines in the PDF. The words now follow the PDF's own rules.
*/
describe("how the receipt is signed", () => {
  it("names who signed on the rider's phone, and never mentions paper", async () => {
    api.getAcknowledgementReceipt.mockResolvedValue({
      ...issuedReceipt(),
      signature: { signerName: "Ana Cruz", signedAt: "2026-10-21T01:05:00.000Z" },
    });
    await renderScreen(<AcknowledgementReceiptScreen />);

    expect(await screen.findByText(/Signed on your rider's phone by Ana Cruz on 21 Oct 2026, 9:05 AM\./)).toBeTruthy();
    expect(screen.getByText("The PDF carries the same figures and who signed it.")).toBeTruthy();
    expect(screen.queryByText(/paper/i)).toBeNull();
  });

  it("says it is signed on the rider's phone while the order is still on its way", async () => {
    api.getOrder.mockResolvedValue(refundOrder({ state: "out_for_delivery", riderId: "user_rider" }));
    api.getAcknowledgementReceipt.mockResolvedValue(issuedReceipt());
    await renderScreen(<AcknowledgementReceiptScreen />);

    expect(await screen.findByText(/You sign it on your rider's phone at your door\./)).toBeTruthy();
    expect(screen.getByText("The PDF carries the same figures.")).toBeTruthy();
    expect(screen.queryByText(/paper/i)).toBeNull();
  });

  it("keeps the paper copy only for a delivery finished without a digital signature", async () => {
    api.getAcknowledgementReceipt.mockResolvedValue(issuedReceipt());
    await renderScreen(<AcknowledgementReceiptScreen />);

    expect(await screen.findByText(/This delivery was signed on your rider's paper copy\./)).toBeTruthy();
    expect(screen.getByText("The PDF carries the same figures, with blank lines for the paper signatures.")).toBeTruthy();
    expect(screen.queryByText(/one you both sign/)).toBeNull();
  });
});
