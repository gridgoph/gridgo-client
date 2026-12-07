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

const screenFor = (order: api.Order, onResult = jest.fn(), onRead = jest.fn()) => (
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} openReceipt onResult={onResult} onShowOrder={jest.fn()} onRead={onRead} />
);

// gridgo-api#570: after "The shop changed the price", Continue shows the QR for the new amount. One press.
it("continues with the new amount once the client has seen it", async () => {
  const order = acceptedOrder([QR_OPTION]);
  servePayStart(order, 2900);
  await renderScreen(screenFor(order));
  fireEvent.press(await screen.findByRole("button", { name: /Continue · pay ₱29/ }));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  expect(screen.getByText("₱29.00")).toBeTruthy();
  expect(screen.queryByTestId("price-changed-notice")).toBeNull();
  expect(api.startExpressPayment).toHaveBeenCalledTimes(1);
});
