import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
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
});

const screenFor = (order: api.Order, onResult = jest.fn(), onRead = jest.fn()) => (
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={onResult} onShowOrder={jest.fn()} onRead={onRead} />
);

const CASH: api.ExpressPayOption = { method: "cash_at_pickup", available: true, reason: null };
// gridgo-api#570: cash sends the amount the client confirmed; a changed price is refused, said in plain
// words with the new amount once the order is read again, and nothing else is sent. One press.
it("cash refused as a changed price reads the order and says the new price", async () => {
  const order = acceptedOrder([CASH, QR_OPTION]);
  jest.mocked(api.payExpress).mockRejectedValue(new api.ApiError(409, { error: "express_price_changed" }));
  const onRead = jest.fn();
  const view = await renderScreen(screenFor(order, jest.fn(), onRead));
  fireEvent.press(screen.getByRole("button", { name: "Confirm · pay ₱43.50 at pickup" }));
  await waitFor(() => expect(onRead).toHaveBeenCalled());
  expect(api.payExpress).toHaveBeenCalledWith(order.id, { method: "cash_at_pickup", expectedAmountMinor: 4350 });
  // The read brings GRIDGO's new figure.
  view.rerender(screenFor(acceptedOrder([CASH, QR_OPTION], {}, { totalMinor: 2900 }), jest.fn(), onRead));
  expect(await screen.findByText("The shop changed the price to ₱29.00.")).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Confirm · pay ₱29(\.00)? at pickup$/ })).toBeTruthy();
  expect(api.payExpress).toHaveBeenCalledTimes(1);
});
