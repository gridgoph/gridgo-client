import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { SafeAreaProvider } from "react-native-safe-area-context";
import type * as api from "@/lib/api";
import { clearRecentOrders, recentOrders } from "@/lib/recentOrders";
import { invalidate } from "@/lib/live";
import OrdersScreen from "@/app/(tabs)/orders";
import { CURRENT_FLOW_ORDER, expectCurrentFlowFlyers, resetReorder } from "@/test/reorderFixtures";
import { renderScreen } from "@/test/renderScreen";

let mockFocused = true;
const mockPush = jest.fn();
const mockListOrders = jest.fn<Promise<api.Order[]>, []>();

jest.mock("expo-router", () => ({
  ...jest.requireActual("@/test/reorderFixtures").reorderRouter((href: unknown) => mockPush(href)),
  useFocusEffect: (effect: () => void) => {
    const focused = mockFocused;
    jest.requireActual("react").useEffect(() => focused ? effect() : undefined, [focused, effect]);
  },
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/test/reorderFixtures").reorderApiMock(),
  listOrders: () => mockListOrders(),
}));

beforeEach(() => {
  mockFocused = true;
  clearRecentOrders();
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

it.each(["orders", "*"] as const)("keeps the search and its rows on screen during a %s refresh and guards Reorder", async (resource) => {
  const rows = [CURRENT_FLOW_ORDER, ...["Labels", "Cards", "Signs"].map((title) => ({ ...CURRENT_FLOW_ORDER, id: title, title }))];
  mockListOrders.mockResolvedValueOnce(rows);
  let finish!: (rows: api.Order[]) => void;
  mockListOrders.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await renderScreen(<OrdersScreen />);
  const search = await screen.findByPlaceholderText("Find a job");
  await fireEvent.changeText(search, "Flyers");
  await act(async () => invalidate(resource));
  await waitFor(() => expect(mockListOrders).toHaveBeenCalledTimes(2));
  expect(recentOrders()).toBeNull();
  expect(screen.getByDisplayValue("Flyers")).toBe(search);
  expect(screen.getByText("Flyers")).toBeTruthy();
  expect(screen.queryByText("Loading your jobs…")).toBeNull();
  expect(screen.getByLabelText("Reorder Flyers")).toBeDisabled();
  await act(async () => finish(rows));
  expect(screen.getByLabelText("Reorder Flyers")).toBeEnabled();
});

it("forgets the previous focus's rows when an invalidation arrives while the mounted tab is hidden", async () => {
  const view = await renderScreen(<OrdersScreen />);
  expect(await screen.findByLabelText("Reorder Flyers")).toBeEnabled();
  mockFocused = false;
  await view.rerender(<SafeAreaProvider><OrdersScreen /></SafeAreaProvider>);
  await act(async () => invalidate("orders"));
  let fail!: (error: Error) => void;
  mockListOrders.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
  mockFocused = true;
  await view.rerender(<SafeAreaProvider><OrdersScreen /></SafeAreaProvider>);
  expect(screen.getByText("Loading your jobs…")).toBeTruthy();
  expect(screen.queryByText("Flyers")).toBeNull();
  await act(async () => fail(new Error("offline")));
  expect(screen.getByText("Could not load")).toBeTruthy();
  expect(screen.queryByText("Flyers")).toBeNull();
});
