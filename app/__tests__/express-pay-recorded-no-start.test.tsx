import { screen } from "@testing-library/react-native";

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

// Final review of #558, item 3a: an older-GRIDGO QR was shown, the client left, the lock route is now
// live, and the order is opened normally. Opening it starts nothing. A remount: own file.
it("opening an order whose QR was shown before waits for a fresh tap", async () => {
  const view = await renderScreen(screenFor(acceptedOrder([QR_OPTION]), true));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  expect(api.startExpressPayment).toHaveBeenCalledTimes(1);
  await view.unmount();
  const order = acceptedOrder([QR_OPTION]);
  servePayStart(order, 4350);
  await renderScreen(screenFor(order));
  expect(await screen.findByRole("button", { name: "Show QR to pay ₱43.50" })).toBeTruthy();
  expect(api.startExpressPayment).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
});
