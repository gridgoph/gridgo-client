import { fireEvent, screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { servePayStart, setPriceLowering } from "@/test/payStartFixtures";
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

// Final review of #558, item 4: QR shown, "Pay cash instead" without confirming, back to QR, Cash,
// Confirm. The answer was for that one confirmation: the question is asked again. Presses: own file.
it("asks again before cash after the QR was shown again", async () => {
  servePayStart(acceptedOrder([CASH, QR_OPTION]), 4350);
  await renderScreen(screenFor(acceptedOrder([CASH, QR_OPTION]), true));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  fireEvent.press(screen.getByRole("tab", { name: "Cash at pickup" }));
  fireEvent.press(await screen.findByRole("button", { name: "Pay cash instead" }));
  fireEvent.press(await screen.findByRole("radio", { name: /QR Ph/ }));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  fireEvent.press(screen.getByRole("tab", { name: "Cash at pickup" }));
  const confirm = screen.queryByRole("button", { name: /^Confirm · pay/ });
  if (confirm) fireEvent.press(confirm);
  expect(await screen.findByText("Already sent the transfer?")).toBeTruthy();
  expect(api.payExpress).not.toHaveBeenCalled();
});
