import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptFirstOrder, FIXED_NOW, seedRequest, SHOP_A, SHOP_B } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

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
  const order = acceptFirstOrder({}, {
    reroute: hold("exhausted", { searchAway: { available: true, deliveryFeeMinor: 0 } }),
    request: { requestId: "order_1", attempt: 3, previousOrderId: "order_0", nextOrderId: null, shopInRound: 3, shopsPerRound: 3 },
  });
  await renderScreen(screenFor(order));
  expect(screen.getByText("No Nearby shop took it")).toBeTruthy();
  expect(screen.getByText("We asked 3 shops. Nothing was charged.")).toBeTruthy();
  expect(screen.getByRole("radio", { name: /Search Away shops too/ }).props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.getByText("We retry for 5 min and notify you")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Search Away shops" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pick a shop myself" })).toBeTruthy();
});

it("after one shop let its minute run out, says it did not answer, not how many a round allows", async () => {
  const order = acceptFirstOrder({}, {
    reroute: hold("exhausted", { searchAway: { available: false, deliveryFeeMinor: null } }),
    events: [{ state: "sending", at: "" }, { state: "timed_out", at: "" }],
  });
  await renderScreen(screenFor(order));
  expect(screen.getByText("The shop did not answer in time. Nothing was charged.")).toBeTruthy();
  expect(screen.queryByText(/We asked 3 shops/)).toBeNull();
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

it("a pricier next shop waits for one tap, with the new total against the old", async () => {
  jest.mocked(api.rerouteExpress).mockResolvedValue({ orderId: "order_2", state: "supplier_assigned", expressOrder: acceptFirstOrder().expressOrder as api.ExpressOrder });
  await renderScreen(screenFor(acceptFirstOrder({}, { reroute: pricier })));
  expect(screen.getByText("The next shop costs more")).toBeTruthy();
  expect(screen.getByText(`${SHOP_A.name} declined. We only move you to a pricier shop if you say yes.`)).toBeTruthy();
  expect(screen.getByText("₱3/page")).toBeTruthy();
  expect(screen.getByText("₱4/page")).toBeTruthy();
  expect(screen.getByText("12 pages × ₱4")).toBeTruthy();
  expect(screen.getByText("GRIDGO service fee")).toBeTruthy();
  expect(screen.queryByText(/GRIDGO service fee ·/)).toBeNull();
  expect(screen.getByText("was ₱43.50", { exact: false })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pick another shop on the map" })).toBeTruthy();
  expect(screen.getByText("Same price or cheaper? We send it on our own, no tap needed.")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: `Send to ${SHOP_B.name} · ₱58` }));
  await waitFor(() => expect(api.rerouteExpress).toHaveBeenCalledWith("order_1", { action: "accept", expectedTotalMinor: 5800 }));
});
