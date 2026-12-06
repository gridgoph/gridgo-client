import { act, fireEvent, screen } from "@testing-library/react-native";

import AsyncStorage from "@react-native-async-storage/async-storage";

import { AcceptFirstScreen, useAcceptFirstPayment } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { servePayStart, setPriceLowering } from "@/test/payStartFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";
import { rehydrateQrRecord, restoreAccount, savedQrRecord } from "@/test/qrShownRestart";
import { useQrShown } from "@/store/expressReceipt";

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
const CASH: api.ExpressPayOption = { method: "cash_at_pickup", available: true, reason: null };
// Review of #558 at a8eaf7a4: the phone's storage read fails once at launch while the saved record
// is still there. A failed read is not an empty one: nothing is written over the saved copy, Pay
// shows no QR, no Send and no cash Confirm, and Try again reads storage again.
it("after a failed read, keeps the saved record, offers no payment, and recovers on Try again", async () => {
  await savedQrRecord({ "u1:order_1:first": 4350 }, { "u1:order_1": { fileId: "old_proof", amountMinor: 4350 } });
  await restoreAccount();
  // The read fails once; the data stays on the phone and later reads work.
  jest.mocked(AsyncStorage.getItem).mockImplementationOnce(() => Promise.reject(new Error("storage busy")));
  await rehydrateQrRecord();
  await act(async () => {
    useAcceptFirstPayment.getState().bind("u1:order_1");
    useAcceptFirstPayment.getState().setProof({ phase: "stored", fileId: "old_proof", fileName: "receipt.png", localUri: null, error: null, progress: 1 });
    useAcceptFirstPayment.getState().setReference("1234567890");
  });
  const name = useQrShown.persist.getOptions().name as string;
  expect(JSON.parse((await AsyncStorage.getItem(name)) as string).state.shown["u1:order_1:first"]).toBe(4350);

  const lowered = acceptedOrder([CASH, QR_OPTION], {}, { totalMinor: 2900 });
  servePayStart(lowered, 2900);
  await renderScreen(screenFor(lowered, true));
  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(screen.getByText("Your payment details on this phone did not load. Try again before you pay.")).toBeTruthy();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
  expect(screen.queryByRole("button", { name: "Send receipt" })).toBeNull();
  expect(api.payExpress).not.toHaveBeenCalled();
  expect(JSON.parse((await AsyncStorage.getItem(name)) as string).state.shown["u1:order_1:first"]).toBe(4350);

  fireEvent.press(retry);
  expect(await screen.findByText("The shop changed the price to ₱29.00.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Send receipt" })).toBeNull();
  expect(api.payExpress).not.toHaveBeenCalled();
});
