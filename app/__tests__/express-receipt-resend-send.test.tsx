import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { AcceptFirstScreen, useAcceptFirstPayment } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { FIXED_NOW, seedRequest } from "@/test/acceptFirstFixtures";
import { releasedRejection, releasedResent } from "@/test/receiptRejectionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), payExpress: jest.fn() }));

// gridgo-api#573: a new receipt goes to Express Pay as QR, once. One press per file.

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
});

it("sends the new receipt to Express Pay once, and hands back GRIDGO's answer", async () => {
  const order = releasedRejection("production");
  const resent = releasedResent();
  let answer: (value: api.ExpressActionResult) => void = () => undefined;
  jest.mocked(api.payExpress).mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  const onResult = jest.fn();
  await renderScreen(<AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={onResult} onShowOrder={jest.fn()} />);
  await act(async () => {
    useAcceptFirstPayment.getState().setProof({ phase: "stored", fileId: "file_receipt", fileName: "receipt.png", localUri: null, error: null, progress: 1 });
    useAcceptFirstPayment.getState().setReference("1234567890");
  });
  const send = await screen.findByRole("button", { name: "Send new receipt" });
  // Two taps in the same frame send one receipt.
  fireEvent.press(send);
  fireEvent.press(send);
  expect(api.payExpress).toHaveBeenCalledTimes(1);
  expect(api.payExpress).toHaveBeenCalledWith(order.id, { method: "qr_ph", reference: "1234567890", proofFileId: "file_receipt", expectedAmountMinor: order.payments!.initial!.amountMinor });
  await act(async () => answer({ orderId: order.id, state: resent.state, expressOrder: resent.expressOrder! }));
  await waitFor(() => expect(onResult).toHaveBeenCalledWith({ orderId: order.id, state: resent.state, expressOrder: resent.expressOrder }));
  // The sent receipt is not kept for a next attempt.
  expect(useAcceptFirstPayment.getState().reference).toBe("");
});
