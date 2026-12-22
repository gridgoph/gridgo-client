import { fireEvent, screen } from "@testing-library/react-native";

import OrderTrackerRoute from "@/app/order/tracker";
import * as api from "@/lib/api";
import { pinOrder, pinTracker, seedRequest, SHOP_A } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";

const mockRouter = { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ id: "order_1" }),
    useRouter: () => mockRouter,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
// The pickup estimate can cross midnight in Davao even while it is the same UTC day.
jest.mock("@/hooks/useVoucherClock", () => ({
  ...jest.requireActual("@/hooks/useVoucherClock"),
  useServerNow: () => Date.parse("2026-12-22T23:45:00+08:00"),
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getOrder: jest.fn() }));

// 83C6494A, 2.8: the live tracker — who did each step, the press count, and no need to stay.
it.each([
  ["2026-12-22T15:55:00Z", "11:55 PM"],
  ["2026-12-22T16:05:00Z", "Wed, Dec 23, 12:05 AM"],
])("shows the Davao estimate for %s consistently in the headline and steps", async (readyBy, label) => {
  seedRequest();
  const steps = pinTracker().steps.map((step) => step.key === "ready" ? { ...step, expectedAt: readyBy } : step);
  jest.mocked(api.getOrder).mockResolvedValue(pinOrder({}, { tracker: pinTracker({ readyBy, steps }) }));
  await renderScreen(<OrderTrackerRoute />);
  expect(await screen.findByText("READY BY ABOUT")).toBeTruthy();
  expect(screen.getByTestId("tracker-ready-by").props.children).toBe(label);
  expect(screen.getByText(`12 pages · A4 · B&W · ${SHOP_A.name} · 200 m`)).toBeTruthy();
  expect(screen.getByText(`Sent to ${SHOP_A.name}`)).toBeTruthy();
  expect(screen.getByTestId("tracker-detail-accepted").props.children).toMatch(/ · by Joan$/);
  expect(screen.getByTestId("tracker-detail-printing").props.children).toMatch(/^Started .* · Antonette$/);
  expect(screen.getByText("60 of 100 pages")).toBeTruthy();
  expect(screen.getByTestId("tracker-detail-ready").props.children).toBe(`about ${label}`);
  expect(screen.getByText("Show your PIN at the counter")).toBeTruthy();
  expect(screen.getByText("We’ll notify you at each step.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Message the shop" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Call in app" })).toBeNull();
});

// The PIN only exists after "I'm on my way", which is on the order's own screen.
it.each([
  ["before the client is on the way", null, "Get your PIN", "Tell the shop you’re on your way to get your PIN"],
  ["once the PIN is issued", { at: "2026-12-22T15:40:00Z", walkMinutes: 5 }, "Show your PIN", "Show your PIN at the counter"],
])("leads a ready order to its PIN %s", async (_when, onMyWay, label, hint) => {
  mockRouter.dismissTo.mockClear();
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(pinOrder({ status: "ready", onMyWay }));
  await renderScreen(<OrderTrackerRoute />);
  expect((await screen.findByTestId("tracker-detail-picked_up")).props.children).toBe(hint);
  await fireEvent.press(screen.getByRole("button", { name: label }));
  expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "order_1" } });
});

// Every product has a tracker; only Express names the shop it chose.
it("keeps GRIDGO the counter on an ordinary order", async () => {
  jest.mocked(api.getOrder).mockResolvedValue({
    id: "order_2",
    state: "production",
    fulfillmentMode: "delivery",
    title: "Flyers",
    size: "A4",
    quantity: 100,
    expressOrder: null,
    tracker: pinTracker({ pickup: null, steps: pinTracker().steps.map((step) => (step.key === "picked_up" ? { key: "delivered", status: "upcoming", at: null } : step)) }),
  } as unknown as api.Order);
  await renderScreen(<OrderTrackerRoute />);
  expect(await screen.findByText("Sent to the printer")).toBeTruthy();
  expect(screen.getByText("Flyers · A4 · 100 pcs")).toBeTruthy();
  expect(screen.getByText("Ready for the rider")).toBeTruthy();
  expect(screen.getByText("Delivered")).toBeTruthy();
  expect(screen.queryByText("Show your PIN at the counter")).toBeNull();
});

// GRIDGO's own steps say "ready" until the door; the order's state says a rider has it (A-42).
it("shows the ride as its own step once a rider has the order", async () => {
  const steps = pinTracker().steps.map((step) =>
    step.key === "picked_up" ? { key: "delivered", status: "upcoming", at: null } : step.key === "ready" ? { ...step, status: "current", at: "2026-12-22T15:40:00Z" } : { ...step, status: "done" });
  jest.mocked(api.getOrder).mockResolvedValue({ ...pinOrder({ status: "ready" }), state: "out_for_delivery", fulfillmentMode: "delivery", tracker: pinTracker({ pickup: null, steps }) } as unknown as api.Order);
  await renderScreen(<OrderTrackerRoute />);
  expect(await screen.findByLabelText("On its way, now")).toBeTruthy();
  expect(screen.getByLabelText(/^Ready for the rider, done/)).toBeTruthy();
  expect(screen.queryByText("READY SINCE")).toBeNull();
});

it("keeps the reference readable and avoids promising a time without an estimate", async () => {
  const steps = pinTracker().steps.map((step) => ({ ...step, expectedAt: null }));
  jest.mocked(api.getOrder).mockResolvedValue(pinOrder({}, { tracker: pinTracker({ readyBy: null, steps }) }));
  await renderScreen(<OrderTrackerRoute />);
  expect(await screen.findByText("Ready time pending")).toBeTruthy();
  expect(screen.queryByText("READY BY ABOUT")).toBeNull();
  expect(screen.queryByTestId("tracker-ready-by")).toBeNull();
  expect(screen.getByTestId("order-reference")).toBeTruthy();
});
