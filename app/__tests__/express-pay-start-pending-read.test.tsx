import { screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { heldOrder, setPriceLowering } from "@/test/payStartFixtures";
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

// Review of #558, finding 2: an order read that arrives while the start is pending never reveals a QR.
it("keeps the QR hidden until the start has answered, then says the change first", async () => {
  const order = acceptedOrder([QR_OPTION]);
  let answer: (value: never) => void = () => undefined;
  jest.mocked(api.startExpressPayment).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const view = await renderScreen(screenFor(order));
  expect(await screen.findByTestId("pay-starting")).toBeTruthy();
  const held = heldOrder(order, 2900);
  await view.rerender(screenFor(held));
  expect(screen.getByTestId("pay-starting")).toBeTruthy();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
  answer({ orderId: order.id, state: order.state, expressOrder: held.expressOrder!, paymentStart: { at: "t", amountMinor: 2900, expiresAt: null } } as never);
  expect(await screen.findByText("The shop changed the price to ₱29.00.")).toBeTruthy();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
});
