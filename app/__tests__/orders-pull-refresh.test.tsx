import { act, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { RefreshControl, type RefreshControlProps } from "react-native";

import { colors } from "@/constants/theme";
import type * as api from "@/lib/api";
import { clearRecentOrders } from "@/lib/recentOrders";
import OrdersScreen from "@/app/(tabs)/orders";
import { CURRENT_FLOW_ORDER, resetReorder } from "@/test/reorderFixtures";
import { renderScreen } from "@/test/renderScreen";

/** Pull down to refresh on Orders: the list's own read, never two at once, in the app's ink. */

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

const order = (id: string, title: string) =>
  ({ ...CURRENT_FLOW_ORDER, id, title, state: "production", timeline: [], paymentStatus: "paid" }) as unknown as api.Order;

beforeEach(() => {
  clearRecentOrders();
  resetReorder();
  mockListOrders.mockReset();
});

it("reads the orders again on a pull, once, and shows what came back", async () => {
  mockListOrders.mockResolvedValueOnce([order("ord_1", "Business cards")]);
  await renderScreen(<OrdersScreen />);
  expect(await screen.findByText("Business cards")).toBeTruthy();
  expect(mockListOrders).toHaveBeenCalledTimes(1);

  const control = screen.getByTestId("orders-scroll").props.refreshControl as ReactElement<RefreshControlProps>;
  expect(control.type).toBe(RefreshControl);
  // Ink on the surface, as every routine control: never the action yellow.
  expect(control.props.tintColor).toBe(colors.light.textPrimary);
  expect(control.props.colors).toEqual([colors.light.textPrimary]);
  expect(control.props.progressBackgroundColor).toBe(colors.light.surface);

  let answer: (orders: api.Order[]) => void = () => undefined;
  mockListOrders.mockReturnValueOnce(new Promise<api.Order[]>((done) => (answer = done)));
  await act(async () => {
    control.props.onRefresh?.();
    // A second pull while the first is still reading sends nothing.
    control.props.onRefresh?.();
  });
  expect(mockListOrders).toHaveBeenCalledTimes(2);
  await act(async () => {
    answer([order("ord_1", "Business cards"), order("ord_2", "Menu boards")]);
  });
  await waitFor(() => expect(screen.getByText("Menu boards")).toBeTruthy());
  expect(mockListOrders).toHaveBeenCalledTimes(2);
});
