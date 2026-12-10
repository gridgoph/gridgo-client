import { screen, waitFor } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { heldOrder, servePayStart, setPriceLowering } from "@/test/payStartFixtures";
import { loweredChange } from "@/test/priceDiscussionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

// gridgo-api#570: the client starts paying before the QR shows, and GRIDGO's hold is the amount to pay.
// Render-only tests: none presses, so they share a file.
beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
  setPriceLowering(true);
});

const screenFor = (order: api.Order, onResult = jest.fn(), onRead = jest.fn()) => (
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} openReceipt onResult={onResult} onShowOrder={jest.fn()} onRead={onRead} />
);

it("shows nothing to pay until GRIDGO has answered", async () => {
  const order = acceptedOrder([QR_OPTION]);
  jest.mocked(api.startExpressPayment).mockReturnValue(new Promise(() => undefined));
  await renderScreen(screenFor(order));
  expect(await screen.findByTestId("pay-starting")).toBeTruthy();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
  expect(screen.queryByLabelText("GRIDGO payment QR")).toBeNull();
});

it("a different amount than the screen showed stops before the QR and says the new price in plain words", async () => {
  const order = acceptedOrder([QR_OPTION]);
  servePayStart(order, 2900);
  await renderScreen(screenFor(order));
  expect(await screen.findByText("The shop changed the price to ₱29.00.")).toBeTruthy();
  expect(screen.getByRole("button", { name: /Continue · pay ₱29/ })).toBeTruthy();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
  expect(screen.queryByRole("button", { name: "Send receipt" })).toBeNull();
});

it("an order GRIDGO already holds pays the held amount without asking again", async () => {
  await renderScreen(screenFor(heldOrder(acceptedOrder([QR_OPTION]), 2900)));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  expect(screen.getByText("₱29.00")).toBeTruthy();
  expect(api.startExpressPayment).not.toHaveBeenCalled();
});

it("a refusal says GRIDGO's reason and offers to look again, with no QR", async () => {
  jest.mocked(api.startExpressPayment).mockRejectedValue(new api.ApiError(409, { error: "express_payment_not_due" }));
  await renderScreen(screenFor(acceptedOrder([QR_OPTION])));
  expect(await screen.findByText("This order is no longer waiting for payment. Here is where it stands now.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
});

it("an older GRIDGO without the route pays as it always did", async () => {
  // seedRequest serves the older GRIDGO's 404.
  await renderScreen(screenFor(acceptedOrder([QR_OPTION])));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  // The QR plate and, matching it, the breakdown total (7AF18935).
  expect(screen.getAllByText("₱43.50")).toHaveLength(2);
  expect(screen.queryByTestId("price-changed-notice")).toBeNull();
  expect(screen.queryByTestId("price-lowered-line")).toBeNull();
});

it("after a lower price, Pay says Shop lowered the price with the new total", async () => {
  const order = acceptedOrder([QR_OPTION], { priceChanges: [loweredChange()] as never }, { totalMinor: 2900 });
  servePayStart(order, 2900);
  await renderScreen(screenFor(order));
  expect(await screen.findByText("Shop lowered the price · New total ₱29.00")).toBeTruthy();
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  expect(screen.queryByTestId("price-changed-notice")).toBeNull();
});

// Re-renders and remounts: last in the file, which a remount spends.
it("starts paying once before the QR shows, hands GRIDGO's answer back, and never again on re-entry", async () => {
  const order = acceptedOrder([QR_OPTION]);
  servePayStart(order, 4350);
  const onResult = jest.fn();
  const first = await renderScreen(screenFor(order, onResult));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  // The QR plate and, matching it, the breakdown total (7AF18935).
  expect(screen.getAllByText("₱43.50")).toHaveLength(2);
  expect(api.startExpressPayment).toHaveBeenCalledTimes(1);
  expect(api.startExpressPayment).toHaveBeenCalledWith(order.id);
  await waitFor(() => expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ paymentStart: expect.objectContaining({ amountMinor: 4350 }) })));
  // A re-render and coming back to Pay do not start it again.
  first.rerender(screenFor(order, onResult));
  first.unmount();
  await renderScreen(screenFor(order, onResult));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  expect(api.startExpressPayment).toHaveBeenCalledTimes(1);
});
