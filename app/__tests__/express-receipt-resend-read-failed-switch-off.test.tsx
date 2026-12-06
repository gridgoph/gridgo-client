import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen } from "@testing-library/react-native";

import { AcceptFirstScreen, useAcceptFirstPayment } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { FIXED_NOW, seedRequest } from "@/test/acceptFirstFixtures";
import { setPriceLowering } from "@/test/payStartFixtures";
import { rehydrateQrRecord, restoreAccount, savedQrRecord } from "@/test/qrShownRestart";
import { releasedRejection } from "@/test/receiptRejectionFixtures";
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
  setPriceLowering(false);
});

// Final review of #558 at b99b0efb: a rejected receipt's replacement screen after the phone's storage
// read failed once. It offers Try again rather than a QR with a Send that never enables, and once a
// read works the new receipt sends as before. Two presses: one test in this file.
it("offers Try again on the replacement screen after a failed read, then sends with lowering switched off", async () => {
  await savedQrRecord({});
  await restoreAccount();
  jest.mocked(AsyncStorage.getItem).mockImplementationOnce(() => Promise.reject(new Error("storage busy")));
  await rehydrateQrRecord();
  const order = releasedRejection("production");
  await renderScreen(<AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />);
  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(screen.getByText("Your payment details on this phone did not load. Try again before you pay.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Send new receipt" })).toBeNull();

  fireEvent.press(retry);
  await screen.findByRole("button", { name: "Send new receipt" });
  await act(async () => {
    useAcceptFirstPayment.getState().setProof({ phase: "stored", fileId: "file_receipt", fileName: "receipt.png", localUri: null, error: null, progress: 1 });
    useAcceptFirstPayment.getState().setReference("1234567890");
  });
  const send = await screen.findByRole("button", { name: "Send new receipt" });
  expect(send.props.accessibilityState?.disabled).not.toBe(true);
  fireEvent.press(send);
  expect(api.payExpress).toHaveBeenCalledWith(order.id, { method: "qr_ph", reference: "1234567890", proofFileId: "file_receipt", expectedAmountMinor: order.payments!.initial!.amountMinor });
});
