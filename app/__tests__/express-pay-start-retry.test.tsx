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

// gridgo-api#570: a refused start is no dead end: Try again reads the order and asks once more. One press.
it("Try again reads the order and starts paying again", async () => {
  const order = acceptedOrder([QR_OPTION]);
  servePayStart(order, 4350);
  jest.mocked(api.startExpressPayment).mockRejectedValueOnce(new api.ApiError(409, { error: "express_payment_expired" }));
  const onRead = jest.fn();
  await renderScreen(screenFor(order, jest.fn(), onRead));
  expect(await screen.findByText("The time to pay ran out. If you already paid, message GRIDGO with your receipt.")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  expect(onRead).toHaveBeenCalled();
  expect(api.startExpressPayment).toHaveBeenCalledTimes(2);
});
