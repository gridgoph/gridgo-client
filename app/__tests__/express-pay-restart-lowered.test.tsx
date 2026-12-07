import { screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { servePayStart, setPriceLowering } from "@/test/payStartFixtures";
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
// Review of #558 at a2742b1f: a launch restores the saved QR record, then signs the same account
// back in. The record must survive that sign-in: reopened at ₱29.00, the ₱43.50 QR still stops Pay.
it("keeps the saved QR amount through the same account's sign-in at launch", async () => {
  await savedQrRecord({ "u1:order_1:first": 4350 });
  await rehydrateQrRecord();
  await restoreAccount();
  const lowered = acceptedOrder([QR_OPTION], {}, { totalMinor: 2900 });
  servePayStart(lowered, 2900);
  await renderScreen(screenFor(lowered));
  expect(await screen.findByText("The shop changed the price to ₱29.00.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Send receipt" })).toBeNull();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
  expect(api.payExpress).not.toHaveBeenCalled();
});
