import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import OrdersScreen from "@/app/(tabs)/orders";

const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: mockPush, replace: jest.fn(), back: jest.fn() },
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    listOrders: jest.fn(async () => []),
    listCatalog: jest.fn(async () => []),
  };
});

function renderInSafeArea(ui: ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 47, left: 0, right: 0, bottom: 34 },
        }}
      >
        {children}
      </SafeAreaProvider>
    ),
  });
}

beforeEach(() => {
  mockPush.mockClear();
});

describe("Orders header", () => {
  // Chat lives in the "+" sheet; the header carries Home's appearance picker instead.
  it("carries cart and the theme picker, no chat, and drops the helper line", async () => {
    await renderInSafeArea(<OrdersScreen />);

    expect(await screen.findByText("Orders")).toBeTruthy();
    expect(screen.getByLabelText("Your order, empty")).toBeTruthy();
    expect(screen.queryByLabelText("Light theme")).toBeNull();
    expect(screen.getByLabelText("Choose theme")).toBeTruthy();
    expect(screen.queryByLabelText("Chat")).toBeNull();
    expect(
      screen.queryByText("Open a job to approve your artwork, pay, or follow the delivery."),
    ).toBeNull();
  });

  it("opens checkout from the cart", async () => {
    await renderInSafeArea(<OrdersScreen />);

    fireEvent.press(await screen.findByLabelText("Your order, empty"));
    expect(mockPush).toHaveBeenCalledWith("/checkout");
  });
});

let mockRefresh: () => Promise<void>;
jest.mock("@/hooks/useLiveRefresh", () => ({
  useLiveRefresh: (_resources: unknown, refresh: () => Promise<void>) => { mockRefresh = refresh; },
}));

jest.mock("@/components/OrderCard", () => ({
  OrderCard: ({ order }: { order: { title: string } }) => {
    const { Text } = jest.requireActual("react-native");
    return <Text>{order.title}</Text>;
  },
}));
it("keeps newer Orders when the focus catalog read finishes late", async () => {
  const api = jest.requireMock("@/lib/api");
  let finish!: (catalog: unknown[]) => void;
  api.listCatalog.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  api.listOrders.mockResolvedValueOnce([{ id: "old", title: "Old job", state: "production" }]);
  api.listOrders.mockResolvedValue([{ id: "new", title: "Current job", state: "production" }]);
  await renderInSafeArea(<OrdersScreen />);
  await act(async () => { await mockRefresh(); });
  expect(screen.getByText("Current job")).toBeTruthy();
  await act(async () => { finish([]); });
  expect(screen.getByText("Current job")).toBeTruthy();
  expect(screen.queryByText("Old job")).toBeNull();
});
