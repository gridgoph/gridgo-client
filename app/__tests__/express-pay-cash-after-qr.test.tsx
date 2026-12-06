import { fireEvent, screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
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

const screenFor = (order: api.Order, onResult = jest.fn()) => (
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} openReceipt onResult={onResult} onShowOrder={jest.fn()} onRead={jest.fn()} />
);

const CASH: api.ExpressPayOption = { method: "cash_at_pickup", available: true, reason: null };

// Review of #558, finding 4: after a QR was on screen, Cash first asks about a transfer already made. One press.
it("asks before switching to cash once a QR was shown", async () => {
  const order = acceptedOrder([CASH, QR_OPTION], {}, {});
  order.expressOrder!.payment!.options!.defaultMethod = "qr_ph";
  await renderScreen(screenFor(order));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  fireEvent.press(screen.getByRole("tab", { name: "Cash at pickup" }));
  expect(await screen.findByText("Already sent the transfer?")).toBeTruthy();
  expect(screen.getByText("Send your receipt instead. Choose cash only if you have not paid.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send my receipt" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pay cash instead" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Confirm · pay/ })).toBeNull();
});
