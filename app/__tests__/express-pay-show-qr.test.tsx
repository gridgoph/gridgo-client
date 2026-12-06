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

// Confirmation review of #558, item 3: the client's tap is what starts paying. One press.
it("starts paying on Show QR, then shows the QR for the held amount", async () => {
  const order = acceptedOrder([QR_OPTION]);
  servePayStart(order, 4350);
  await renderScreen(screenFor(order));
  fireEvent.press(await screen.findByRole("button", { name: "Show QR to pay ₱43.50" }));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  expect(api.startExpressPayment).toHaveBeenCalledTimes(1);
});
