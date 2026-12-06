import { screen, waitFor } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { heldOrder, servePayStart, setPriceLowering } from "@/test/payStartFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
  setPriceLowering(true);
});

// gridgo-api#570: the order screen adopts pay/start's answer, so the order then carries the hold.
// The changed price is still said before any QR. A re-render, so it has its own file.
it("keeps the changed-price notice after the held order is adopted", async () => {
  const order = acceptedOrder([QR_OPTION]);
  servePayStart(order, 2900);
  const onResult = jest.fn();
  const view = await renderScreen(
    <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} openReceipt onResult={onResult} onShowOrder={jest.fn()} />,
  );
  await waitFor(() => expect(onResult).toHaveBeenCalled());
  view.rerender(<AcceptFirstScreen order={heldOrder(order, 2900)} previous={null} now={FIXED_NOW} openReceipt onResult={onResult} onShowOrder={jest.fn()} />);
  expect(await screen.findByText("The shop changed the price to ₱29.00.")).toBeTruthy();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
  expect(api.startExpressPayment).toHaveBeenCalledTimes(1);
});
