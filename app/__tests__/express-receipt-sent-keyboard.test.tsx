import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Keyboard } from "react-native";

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

// dev-client-layout-20261218: after Send the form gave way to the review and Gboard stayed up with
// nothing focused. The keyboard goes while the reference field still has focus. One press.
it("puts the keyboard away as the receipt is sent", async () => {
  const order = heldOrder(acceptedOrder([QR_OPTION], {}, { totalMinor: 2900 }), 2900);
  jest.mocked(api.payExpress).mockReturnValue(new Promise(() => undefined));
  const dismiss = jest.spyOn(Keyboard, "dismiss");
  await renderScreen(
    <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} openReceipt onResult={jest.fn()} onShowOrder={jest.fn()} onRead={jest.fn()} />,
  );
  await act(async () => {
    useAcceptFirstPayment.getState().setProof({ phase: "stored", fileId: "file_receipt", fileName: "receipt.png", localUri: null, error: null, progress: 1 });
    useAcceptFirstPayment.getState().setReference("1234567890");
  });
  dismiss.mockClear();
  fireEvent.press(await screen.findByRole("button", { name: "Send receipt" }));
  await waitFor(() => expect(api.payExpress).toHaveBeenCalledTimes(1));
  expect(dismiss).toHaveBeenCalledTimes(1);
});
