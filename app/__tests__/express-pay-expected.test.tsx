import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { AcceptFirstScreen, useAcceptFirstPayment } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { heldOrder, setPriceLowering } from "@/test/payStartFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), payExpress: jest.fn() }));

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
  setPriceLowering(true);
});

const screenFor = (order: api.Order, onResult = jest.fn(), onRead = jest.fn()) => (
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} openReceipt onResult={onResult} onShowOrder={jest.fn()} onRead={onRead} />
);

// gridgo-api#570: the receipt carries the amount the client was shown, GRIDGO's held one. One press.
it("sends the receipt once, with the held amount as the expected amount", async () => {
  const order = heldOrder(acceptedOrder([QR_OPTION], {}, { totalMinor: 2900 }), 2900);
  jest.mocked(api.payExpress).mockReturnValue(new Promise(() => undefined));
  await renderScreen(screenFor(order));
  await act(async () => {
    useAcceptFirstPayment.getState().setProof({ phase: "stored", fileId: "file_receipt", fileName: "receipt.png", localUri: null, error: null, progress: 1 });
    useAcceptFirstPayment.getState().setReference("1234567890");
  });
  const send = await screen.findByRole("button", { name: "Send receipt" });
  // Two taps in the same frame send one receipt.
  fireEvent.press(send);
  fireEvent.press(send);
  await waitFor(() => expect(api.payExpress).toHaveBeenCalledTimes(1));
  expect(api.payExpress).toHaveBeenCalledWith(order.id, {
    method: "qr_ph",
    reference: "1234567890",
    proofFileId: "file_receipt",
    expectedAmountMinor: 2900,
  });
  expect(api.startExpressPayment).not.toHaveBeenCalled();
});
