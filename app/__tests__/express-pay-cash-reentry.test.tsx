import { fireEvent, screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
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

const CASH: api.ExpressPayOption = { method: "cash_at_pickup", available: true, reason: null };

// Confirmation review of #558, item 4: a QR shown earlier for this attempt, Pay reopened on cash
// (the server's default). Confirm asks about a transfer already made first. One press.
it("asks before confirming cash when a QR was shown for this attempt, however cash was reached", async () => {
  const order = acceptedOrder([CASH, QR_OPTION]);
  useQrShown.getState().record(useQrShown.getState().keyFor(null, order.id, null), 4350);
  await renderScreen(screenFor(order));
  fireEvent.press(await screen.findByRole("button", { name: /^Confirm · pay ₱43(\.50)? at pickup$/ }));
  expect(await screen.findByText("Already sent the transfer?")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send my receipt" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pay cash instead" })).toBeTruthy();
  expect(api.payExpress).not.toHaveBeenCalled();
});
