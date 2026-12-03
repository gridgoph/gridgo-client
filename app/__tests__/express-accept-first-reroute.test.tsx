import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptFirstOrder, FIXED_NOW, seedRequest, SHOP_A, SHOP_B } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
import { expectNoServiceFee, setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  rerouteExpress: jest.fn(),
}));

// DCF1099B items 2–3. One press per file (RNTL 14 on React 19): it goes last.

const hold = (status: string, extra: Partial<api.ExpressReroute> = {}): api.ExpressReroute => ({
  status,
  at: "",
  expiresAt: null,
  nextOrderId: null,
  retryUntil: null,
  candidate: null,
  searchAway: null,
  options: [],
  ...extra,
});

const pricier = hold("price_check", {
  candidate: {
    supplierId: SHOP_B.supplierId,
    name: SHOP_B.name,
    printerType: "shop",
    distanceMeters: 450,
    readyAt: null,
    printingMinor: 4800,
    gridgoFeeMinor: 1000,
    deliveryFeeMinor: 0,
    totalMinor: 5800,
    previousTotalMinor: 4350,
  },
});

const screenFor = (order: api.Order, previous: api.Order | null = null) => (
  <AcceptFirstScreen order={order} previous={previous} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />
);

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
});

it("moves on its own at the same price, and says who was busy", async () => {
  const previous = acceptFirstOrder({ state: "cancelled" }, { events: [{ state: "declined", at: "" }] });
  const order = acceptFirstOrder(
    { id: "order_2", supplierId: SHOP_B.supplierId },
    {
      currentSupplierId: SHOP_B.supplierId,
      request: { requestId: "order_1", attempt: 2, previousOrderId: "order_1", nextOrderId: null, shopInRound: 2, shopsPerRound: 3 },
    },
  );
  await renderScreen(screenFor(order, previous));
  expect(screen.getByText(`${SHOP_A.name} is busy right now. No charge was made.`)).toBeTruthy();
  expect(screen.getByText("Next nearest · Shop 2 of 3")).toBeTruthy();
  expect(screen.getByText(`Asking ${SHOP_B.name}`)).toBeTruthy();
  expect(screen.getByText("Away · ★ 4.7 · same price")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pick a shop myself" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
});

it("after three shops, offers Away, keep trying, pick myself or cancel — nothing charged", async () => {
  const order = acceptFirstOrder({}, { reroute: hold("exhausted", { searchAway: { available: true, deliveryFeeMinor: 0 } }) });
  await renderScreen(screenFor(order));
  expect(screen.getByText("No Nearby shop took it")).toBeTruthy();
  expect(screen.getByText("We asked 3 shops. Nothing was charged.")).toBeTruthy();
  expect(screen.getByRole("radio", { name: /Search Away shops too/ }).props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.getByText("We retry for 5 min and notify you")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Search Away shops" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pick a shop myself" })).toBeTruthy();
});

it("on Deliver, the higher delivery fee is on the button", async () => {
  const order = acceptFirstOrder(
    { fulfillmentMode: "delivery", deliveryFeeMinor: 8900 },
    { reroute: hold("exhausted", { searchAway: { available: true, deliveryFeeMinor: 14900 } }) },
  );
  await renderScreen(screenFor(order));
  expect(screen.getByText("More open shops farther away · delivery ₱89 → ₱149")).toBeTruthy();
  expect(screen.getByText("Delivery stays ₱89 · we retry 5 min")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Search Away · ₱149 delivery" })).toBeTruthy();
});

// UX review C-07: a shop that let its minute run out did not decline.
it("says a shop that never answered gave no answer, not that it declined", async () => {
  await renderScreen(screenFor(acceptFirstOrder({}, { reroute: pricier, events: [{ state: "timed_out", at: "" }] })));
  expect(screen.getByText(`No answer from ${SHOP_A.name}. We only move you to a pricier shop if you say yes.`)).toBeTruthy();
  expect(screen.getByLabelText(`${SHOP_A.name}, no answer`)).toBeTruthy();
  expect(screen.queryByText(/declined/)).toBeNull();
});

// Review of #517: GRIDGO's cut in pesos appears on no client screen. With the
// switch off there is no fee row at all, and the figures are the same.
it("a pricier next shop shows no sign of the fee when Operations switched it off", async () => {
  setServiceFeeSwitch(false);
  await renderScreen(screenFor(acceptFirstOrder({}, { reroute: pricier })));
  expect(screen.getByText("about ₱3.63/page")).toBeTruthy();
  expect(screen.getByText("about ₱4.83/page")).toBeTruthy();
  expect(screen.getByText("12 pages")).toBeTruthy();
  expect(screen.getByText("₱58")).toBeTruthy();
  expect(screen.queryByText(/GRIDGO fee/)).toBeNull();
  expectNoServiceFee(screen);
  expect(screen.getByRole("button", { name: `Send to ${SHOP_B.name} · ₱58` })).toBeTruthy();
});

it("a pricier next shop waits for one tap, with the new total against the old", async () => {
  jest.mocked(api.rerouteExpress).mockResolvedValue({ orderId: "order_2", state: "supplier_assigned", expressOrder: acceptFirstOrder().expressOrder as api.ExpressOrder });
  await renderScreen(screenFor(acceptFirstOrder({}, { reroute: pricier })));
  expect(screen.getByText("The next shop costs more")).toBeTruthy();
  expect(screen.getByText(`${SHOP_A.name} declined. We only move you to a pricier shop if you say yes.`)).toBeTruthy();
  // Per-page prices are GRIDGO's, fee inside, never the shop's own ₱3 and ₱4.
  expect(screen.getByText("about ₱3.63/page")).toBeTruthy();
  expect(screen.getByText("about ₱4.83/page")).toBeTruthy();
  expect(screen.queryByText("₱4/page")).toBeNull();
  expect(screen.getByText("12 pages")).toBeTruthy();
  expect(screen.getByText("₱58")).toBeTruthy();
  // The fee is a tap-to-explain row with its rate and no amount.
  expect(screen.getByText("Service fee · 20%")).toBeTruthy();
  expect(screen.queryByText(/GRIDGO fee/)).toBeNull();
  expect(screen.queryByText("₱10")).toBeNull();
  expect(screen.getByText("was ₱43.50", { exact: false })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pick another shop on the map" })).toBeTruthy();
  expect(screen.getByText("Same price or cheaper? We send it on our own, no tap needed.")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: `Send to ${SHOP_B.name} · ₱58` }));
  await waitFor(() => expect(api.rerouteExpress).toHaveBeenCalledWith("order_1", { action: "accept", expectedTotalMinor: 5800 }));
});
