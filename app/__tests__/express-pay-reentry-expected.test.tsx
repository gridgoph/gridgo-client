import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { AcceptFirstScreen, useAcceptFirstPayment } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { useQrShown } from "@/store/expressReceipt";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { setPriceLowering } from "@/test/payStartFixtures";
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

const screenFor = (order: api.Order, openReceipt = false) => (
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} onRead={jest.fn()} openReceipt={openReceipt} />
);

// Confirmation review of #558, item 1: a receipt goes out with the amount on screen when it was added. One press.
it("sends the amount the receipt was added at, never the payable read later", async () => {
  jest.mocked(api.payExpress).mockResolvedValue({ orderId: "order_1" } as never);
  const order = acceptedOrder([QR_OPTION]);
  await renderScreen(screenFor(order, true));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  await act(async () => {
    useAcceptFirstPayment.getState().setProof({ phase: "stored", fileId: "proof_of_4350", fileName: "receipt.png", localUri: null, error: null, progress: 1 });
    useAcceptFirstPayment.getState().setReference("1234567890");
  });
  fireEvent.press(await screen.findByRole("button", { name: "Send receipt" }));
  await waitFor(() => expect(api.payExpress).toHaveBeenCalled());
  expect(jest.mocked(api.payExpress).mock.calls[0][1]).toMatchObject({ proofFileId: "proof_of_4350", expectedAmountMinor: 4350 });
  // The receipt is sent: the amount it was added at goes with its draft.
  await waitFor(() => expect(useQrShown.getState().proofs).toEqual({}));
});
