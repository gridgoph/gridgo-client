import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptFirstOrder, FIXED_NOW, seedRequest, SHOP_B } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  cancelExpressRequest: jest.fn(),
  rerouteExpress: jest.fn(),
}));

// Shot 007: cancelling from "The next shop costs more" uses the existing
// pre-acceptance cancel path. The double-press test stays last (RNTL 14).

const pricier: api.ExpressReroute = {
  status: "price_check",
  at: "",
  expiresAt: null,
  nextOrderId: null,
  retryUntil: null,
  searchAway: null,
  options: [],
  candidate: {
    supplierId: SHOP_B.supplierId,
    name: SHOP_B.name,
    printerType: "shop",
    distanceMeters: 450,
    readyAt: null,
    printingMinor: 7000,
    gridgoFeeMinor: 1400,
    deliveryFeeMinor: 0,
    totalMinor: 8050,
    previousTotalMinor: 2400,
  },
};

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(false);
  jest.mocked(api.cancelExpressRequest).mockReset();
  jest.mocked(api.rerouteExpress).mockReset();
});

it("offers Message GRIDGO instead of Cancel on a price check whose payment is already confirmed", async () => {
  const paid = acceptFirstOrder(
    { payments: { initial: { status: "confirmed", amountMinor: 2400, method: "qr_manual" } } } as Partial<api.Order>,
    { reroute: pricier, events: [{ state: "timed_out", at: "" }] },
  );
  await renderScreen(<AcceptFirstScreen order={paid} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />);
  expect(screen.getByText("The next shop costs more")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Cancel request" })).toBeNull();
  expect(screen.getByRole("button", { name: "Message GRIDGO" })).toBeTruthy();
});

it("leads to the map when the offer's price moved, because sending it again is always refused", async () => {
  jest.mocked(api.rerouteExpress).mockRejectedValue(new api.ApiError(409, { error: "express_price_changed" }));
  const order = acceptFirstOrder({}, { reroute: pricier, events: [{ state: "timed_out", at: "" }] });
  await renderScreen(<AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />);
  await fireEvent.press(screen.getByRole("button", { name: /^Send to / }));
  expect(await screen.findByText("This shop's price changed. Pick it on the map to see the new total.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pick another shop on the map" })).toBeTruthy();
});

it("cancels an unpaid price check through cancelExpressRequest after confirming", async () => {
  const onResult = jest.fn();
  const cancelled: api.ExpressActionResult = {
    orderId: "order_1",
    state: "cancelled",
    expressOrder: acceptFirstOrder({}, { status: "cancelled" }).expressOrder as api.ExpressOrder,
  };
  jest.mocked(api.cancelExpressRequest).mockResolvedValue(cancelled);
  const order = acceptFirstOrder({}, { reroute: pricier, events: [{ state: "timed_out", at: "" }] });
  await renderScreen(<AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={onResult} onShowOrder={jest.fn()} />);
  fireEvent.press(screen.getByRole("button", { name: "Cancel request" }));
  expect(await screen.findByText("Cancel this request?")).toBeTruthy();
  const buttons = screen.getAllByRole("button", { name: "Cancel request" });
  fireEvent.press(buttons[buttons.length - 1]);
  await waitFor(() => expect(api.cancelExpressRequest).toHaveBeenCalledWith("order_1"));
  expect(api.rerouteExpress).not.toHaveBeenCalled();
  expect(onResult).toHaveBeenCalledWith(cancelled);
});
