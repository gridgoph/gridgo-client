import { fireEvent, screen } from "@testing-library/react-native";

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
// Review of #558 at a2742b1f: the same restart, then cash. The saved QR still asks first.
it("asks about a transfer before cash after the same account signs in at launch", async () => {
  await savedQrRecord({ "u1:order_1:first": 4350 });
  await rehydrateQrRecord();
  await restoreAccount();
  await renderScreen(screenFor(acceptedOrder([CASH, QR_OPTION])));
  fireEvent.press(await screen.findByRole("button", { name: "Confirm · pay ₱43.50 at pickup" }));
  expect(await screen.findByText("Already sent the transfer?")).toBeTruthy();
  expect(api.payExpress).not.toHaveBeenCalled();
});
