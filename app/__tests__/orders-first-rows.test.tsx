import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Dimensions } from "react-native";

import type * as api from "@/lib/api";
import { FIRST_ROWS, unscrolledRows } from "@/hooks/useRowsInSteps";
import { clearRecentOrders } from "@/lib/recentOrders";
import OrdersScreen from "@/app/(tabs)/orders";
import { CURRENT_FLOW_ORDER, resetReorder } from "@/test/reorderFixtures";
import { renderScreen } from "@/test/renderScreen";

/**
 * A long history must not make the tab wait for every card. Orders draws the
 * first cards with the first paint, a few screens more straight after, and
 * the rest once the list is scrolled, in the same order, so the list ends up
 * exactly as it was (`hooks/useRowsInSteps.ts`). Before this, all 49 cards of
 * this account mounted in one commit.
 */

const mockListOrders = jest.fn<Promise<api.Order[]>, []>();
/** Card ids, grouped by the commit that mounted them. */
const mockCommits: string[][] = [];
let mockCommitOpen = false;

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
jest.mock("@/components/OrderCard", () => ({
  OrderCard: ({ order }: { order: { id: string; title: string } }) => {
    const { useEffect } = jest.requireActual("react");
    const { Text } = jest.requireActual("react-native");
    useEffect(() => {
      // Every effect of one commit runs in the same task.
      if (!mockCommitOpen) {
        mockCommitOpen = true;
        mockCommits.push([]);
        queueMicrotask(() => {
          mockCommitOpen = false;
        });
      }
      mockCommits[mockCommits.length - 1].push(order.id);
    }, [order.id]);
    return <Text>{order.title}</Text>;
  },
}));

const order = (index: number, state: string) =>
  ({
    ...CURRENT_FLOW_ORDER,
    id: `ord_${index}`,
    title: `Job ${index}`,
    state,
    timeline: [],
    paymentStatus: "paid",
  }) as unknown as api.Order;

beforeEach(() => {
  clearRecentOrders();
  resetReorder();
  mockCommits.length = 0;
  mockCommitOpen = false;
});

it("draws a short list in one go", async () => {
  mockListOrders.mockResolvedValue([order(1, "production"), order(2, "production"), order(3, "completed")]);
  await renderScreen(<OrdersScreen />);
  await waitFor(() => expect(mockCommits.flat()).toHaveLength(3));
  expect(mockCommits).toHaveLength(1);
  expect(screen.getByTestId("orders-finished")).toBeTruthy();
});

// Last in the file: it sends an event (see ENGINEERING.md, Running and testing).
it("draws the top of a long list first, and the rest once it is scrolled, all in order", async () => {
  // 30 still moving, then 19 finished: the size of the reviewer's test account.
  const orders = [
    ...Array.from({ length: 30 }, (_, index) => order(index + 1, "production")),
    ...Array.from({ length: 19 }, (_, index) => order(index + 31, "completed")),
  ];
  mockListOrders.mockResolvedValue(orders);
  await renderScreen(<OrdersScreen />);

  // Without a scroll: the first paint, then a few screens more, and no further.
  const unscrolled = unscrolledRows(Dimensions.get("window").height);
  expect(unscrolled).toBeLessThan(40);
  await waitFor(() => expect(mockCommits.flat()).toHaveLength(unscrolled));
  expect(mockCommits[0]).toHaveLength(FIRST_ROWS);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(mockCommits.flat()).toHaveLength(unscrolled);
  expect(screen.queryByText("Job 49")).toBeNull();
  expect(screen.queryByTestId("orders-finished")).toBeNull();

  // The first scroll brings the rest, ahead of the finger.
  fireEvent.scroll(screen.getByTestId("orders-scroll"), {
    nativeEvent: { contentOffset: { y: 120 }, contentSize: { height: 4000 }, layoutMeasurement: { height: 800 } },
  });
  await waitFor(() => expect(mockCommits.flat()).toHaveLength(49));
  // Nothing was skipped or reordered on the way to the full list.
  expect(mockCommits.flat()).toEqual(orders.map((row) => row.id));
  expect(screen.getByText("Job 49")).toBeTruthy();
  expect(screen.getByTestId("orders-finished")).toBeTruthy();
});
