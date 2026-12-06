import { screen } from "@testing-library/react-native";

import AsyncStorage from "@react-native-async-storage/async-storage";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { setPriceLowering } from "@/test/payStartFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";
import { rehydrateQrRecord, restoreAccount, savedQrRecord } from "@/test/qrShownRestart";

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
// Review of #558 at a8eaf7a4: after a failed read, cash cannot be confirmed either.
it("does not confirm cash while the saved record has not loaded", async () => {
  await savedQrRecord({ "u1:order_1:first": 4350 });
  await restoreAccount();
  // The read fails once; the data stays on the phone and later reads work.
  jest.mocked(AsyncStorage.getItem).mockImplementationOnce(() => Promise.reject(new Error("storage busy")));
  await rehydrateQrRecord();
  await renderScreen(screenFor(acceptedOrder([CASH, QR_OPTION])));
  const confirm = await screen.findByRole("button", { name: "Confirm · pay ₱43.50 at pickup" });
  expect(confirm.props.accessibilityState?.disabled).toBe(true);
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(api.payExpress).not.toHaveBeenCalled();
});
