import { screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest, SHOP_A } from "@/test/acceptFirstFixtures";
import { resetServerClock } from "@/lib/serverClock";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

// Review of #519: after Agree the order has five minutes to pay (`payBy` ≈ 4:52 here). A phone
// whose clock is six minutes off, without GRIDGO's time (a browser), must neither close the window
// nor count it down: GRIDGO cancels the order when it really ends. Render-only, no presses.

const SIX_MINUTES = 6 * 60_000;
const CASH_OFF: api.ExpressPayOption = { method: "cash_at_pickup", available: false, reason: "cash_disabled" };

const screenAt = (now: number) => (
  <AcceptFirstScreen order={acceptedOrder([CASH_OFF, QR_OPTION])} previous={null} now={now} onResult={jest.fn()} onShowOrder={jest.fn()} />
);

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
  resetServerClock(0, false);
});

it("a phone six minutes fast keeps Pay open and says it is checking the time", async () => {
  await renderScreen(screenAt(FIXED_NOW + SIX_MINUTES));
  expect(screen.queryByText("Time to pay ran out")).toBeNull();
  expect(screen.getByText(`${SHOP_A.name} accepted`)).toBeTruthy();
  expect(screen.getByText("Add your receipt")).toBeTruthy();
  expect(screen.getAllByText("Checking the time left to pay with GRIDGO").length).toBeGreaterThan(0);
  expect(screen.queryByText("0:00")).toBeNull();
});

it("a phone six minutes slow shows no ten-minute countdown on a five-minute window", async () => {
  await renderScreen(screenAt(FIXED_NOW - SIX_MINUTES));
  expect(screen.getByText("Add your receipt")).toBeTruthy();
  expect(screen.queryByText(/^1\d:\d\d$/)).toBeNull();
  expect(screen.queryByText(/\d+:\d\d/)).toBeNull();
  expect(screen.getAllByText("Checking the time left to pay with GRIDGO").length).toBeGreaterThan(0);
});

it("with GRIDGO's time the window counts down and closes on GRIDGO's clock", async () => {
  resetServerClock(0, true);
  await renderScreen(screenAt(FIXED_NOW + SIX_MINUTES));
  expect(screen.getByText("Time to pay ran out")).toBeTruthy();
});

it("GRIDGO's cancel still ends it when the time is unknown", async () => {
  const order = acceptedOrder([CASH_OFF, QR_OPTION]);
  const cancelled = {
    ...order,
    state: "cancelled",
    expressOrder: { ...order.expressOrder, events: [...(order.expressOrder?.events ?? []), { state: "payment_expired", at: new Date(FIXED_NOW).toISOString() }] },
  } as api.Order;
  await renderScreen(<AcceptFirstScreen order={cancelled} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />);
  expect(screen.getByText("Time to pay ran out")).toBeTruthy();
});
