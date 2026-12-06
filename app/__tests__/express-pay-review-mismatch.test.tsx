import { screen } from "@testing-library/react-native";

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

const screenFor = (order: api.Order, onResult = jest.fn()) => (
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={onResult} onShowOrder={jest.fn()} onRead={jest.fn()} />
);

// Review of #558, finding 6: a receipt flagged for a different amount says what GRIDGO checks.
function reviewing(reason?: string) {
  const order = acceptedOrder([QR_OPTION], {}, { state: "initial_payment_review" });
  order.expressOrder!.payment = {
    ...order.expressOrder!.payment!,
    status: "pending_confirmation",
    options: null,
    review: { requestedAt: new Date(FIXED_NOW).toISOString(), dueAt: new Date(FIXED_NOW + 5 * 60_000).toISOString(), ...(reason ? { reason, expectedAmountMinor: 4350, payableAmountMinor: 2900 } : {}) },
  };
  return order;
}

it("a different amount: GRIDGO checks the difference, wait and do not pay again", async () => {
  await renderScreen(screenFor(reviewing("amount_mismatch")));
  expect(await screen.findByText("GRIDGO is checking your payment")).toBeTruthy();
  expect(screen.getByText(/GRIDGO is checking a difference between your receipt \(₱43\.50\) and the amount due \(₱29\.00\)\. Wait for GRIDGO and do not pay again\./)).toBeTruthy();
  expect(screen.queryByText(/are checked before/)).toBeNull();
});

it("a larger order keeps its own wording", async () => {
  await renderScreen(screenFor(reviewing()));
  expect(await screen.findByText(/are checked before/)).toBeTruthy();
});
