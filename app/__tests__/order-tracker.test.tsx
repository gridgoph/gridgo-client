import { screen } from "@testing-library/react-native";

import OrderTrackerRoute from "@/app/order/tracker";
import * as api from "@/lib/api";
import { pinOrder, pinTracker, seedRequest, SHOP_A } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";

const mockRouter = { push: jest.fn(), replace: jest.fn(), canGoBack: () => true };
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
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getOrder: jest.fn() }));

// 83C6494A, 2.8: the live tracker — who did each step, the press count, and no need to stay.
it("draws the ready time and every step with who did it", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(pinOrder());
  await renderScreen(<OrderTrackerRoute />);
  expect(await screen.findByText("READY BY ABOUT")).toBeTruthy();
  expect(screen.getByTestId("tracker-ready-by").props.children).toMatch(/^\d{1,2}:\d{2} (AM|PM)$/);
  expect(screen.getByText(`12 pages · A4 · B&W · ${SHOP_A.name} · 200 m`)).toBeTruthy();
  expect(screen.getByText(`Sent to ${SHOP_A.name}`)).toBeTruthy();
  expect(screen.getByTestId("tracker-detail-accepted").props.children).toMatch(/ · by Joan$/);
  expect(screen.getByTestId("tracker-detail-printing").props.children).toMatch(/^Started .* · Antonette$/);
  expect(screen.getByText("60 of 100 pages")).toBeTruthy();
  expect(screen.getByTestId("tracker-detail-ready").props.children).toMatch(/^about /);
  expect(screen.getByText("Show your PIN at the counter")).toBeTruthy();
  expect(screen.getByText("We notify you at every step. You don't need to keep this open.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Message the shop" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Call in app" })).toBeTruthy();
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

it("keeps the reference readable and avoids promising a time without an estimate", async () => {
  const steps = pinTracker().steps.map((step) => ({ ...step, expectedAt: null }));
  jest.mocked(api.getOrder).mockResolvedValue(pinOrder({}, { tracker: pinTracker({ readyBy: null, steps }) }));
  await renderScreen(<OrderTrackerRoute />);
  expect(await screen.findByText("Ready time pending")).toBeTruthy();
  expect(screen.queryByText("READY BY ABOUT")).toBeNull();
  expect(screen.queryByTestId("tracker-ready-by")).toBeNull();
  expect(screen.getByTestId("order-reference")).toBeTruthy();
});
