import { screen, within } from "@testing-library/react-native";

import type * as api from "@/lib/api";
import { clearRecentOrders } from "@/lib/recentOrders";
import OrdersScreen from "@/app/(tabs)/orders";
import { CURRENT_FLOW_ORDER, resetReorder } from "@/test/reorderFixtures";
import { renderScreen } from "@/test/renderScreen";

const mockListOrders = jest.fn<Promise<api.Order[]>, []>();

jest.mock("expo-router", () => ({
  ...jest.requireActual("@/test/reorderFixtures").reorderRouter(() => undefined),
  useLocalSearchParams: () => ({}),
  useFocusEffect: (effect: () => void) => {
    jest.requireActual("react").useEffect(() => effect(), [effect]);
  },
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/test/reorderFixtures").reorderApiMock(),
  listOrders: () => mockListOrders(),
}));

const order = (id: string, title: string, state: string) =>
  ({ ...CURRENT_FLOW_ORDER, id, title, state, timeline: [], paymentStatus: "paid" }) as unknown as api.Order;

beforeEach(() => {
  clearRecentOrders();
  resetReorder();
});

// Astra's pilot: three orders, so no filter bar, and the default All view (review of #682).
it("puts completed, paid-out and cancelled orders under Finished, after what is still moving", async () => {
  mockListOrders.mockResolvedValue([
    order("ord_paid", "COD flyers", "payout_released"),
    order("ord_print", "Business cards", "production"),
    order("ord_done", "Stickers", "completed"),
    order("ord_window", "Menu boards", "issue_window_open"),
    order("ord_cancel", "Banner", "cancelled"),
  ]);
  await renderScreen(<OrdersScreen />);
  const finished = await screen.findByTestId("orders-finished");
  expect(within(finished).getByText("FINISHED")).toBeTruthy();
  for (const title of ["COD flyers", "Stickers", "Banner"]) expect(within(finished).getByText(title)).toBeTruthy();
  // Printing, and delivered but still open to a report, stay with the active orders.
  for (const title of ["Business cards", "Menu boards"]) expect(within(finished).queryByText(title)).toBeNull();
  expect(screen.getByText("Business cards")).toBeTruthy();
  expect(screen.getByText("Menu boards")).toBeTruthy();
});

it("draws no Finished heading when nothing is finished", async () => {
  mockListOrders.mockResolvedValue([order("ord_print", "Business cards", "production")]);
  await renderScreen(<OrdersScreen />);
  expect(await screen.findByText("Business cards")).toBeTruthy();
  expect(screen.queryByTestId("orders-finished")).toBeNull();
});
