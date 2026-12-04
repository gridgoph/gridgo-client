import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import type * as api from "@/lib/api";
import { recentOrders } from "@/lib/recentOrders";
import { invalidate } from "@/lib/live";
import OrdersScreen from "@/app/(tabs)/orders";
import { CURRENT_FLOW_ORDER, expectCurrentFlowFlyers, resetReorder } from "@/test/reorderFixtures";
import { renderScreen } from "@/test/renderScreen";

const mockPush = jest.fn();
const mockListOrders = jest.fn<Promise<api.Order[]>, []>();

jest.mock("expo-router", () =>
  jest.requireActual("@/test/reorderFixtures").reorderRouter((href: unknown) => mockPush(href)),
);
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/test/reorderFixtures").reorderApiMock(),
  listOrders: () => mockListOrders(),
}));

beforeEach(() => {
  mockPush.mockClear();
  mockListOrders.mockReset().mockResolvedValue([CURRENT_FLOW_ORDER]);
  resetReorder();
});

it("takes the Orders tab's Reorder into the current flow with the job carried", async () => {
  await renderScreen(<OrdersScreen />);

  fireEvent.press(await screen.findByLabelText("Reorder Flyers"));

  await waitFor(() => expect(mockPush).toHaveBeenCalled());
  expectCurrentFlowFlyers(mockPush);
});

it("withholds an invalidated action on returning to Orders and when the new read fails", async () => {
  const first = await renderScreen(<OrdersScreen />);
  expect(await screen.findByLabelText("Reorder Flyers")).toBeTruthy();
  await first.unmount();
  invalidate("orders");
  let fail!: (error: Error) => void;
  expect(recentOrders()).toBeNull();
  mockListOrders.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
  await renderScreen(<OrdersScreen />);
  expect(screen.queryByLabelText("Reorder Flyers")).toBeNull();
  expect(screen.getByText("Loading your jobs…")).toBeTruthy();
  await act(async () => fail(new Error("offline")));
  expect(await screen.findByText("Could not load")).toBeTruthy();
  expect(screen.queryByLabelText("Reorder Flyers")).toBeNull();
});
