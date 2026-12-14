import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import HomeScreen from "@/app/(tabs)/home";
import { clearRecentOrders } from "@/lib/recentOrders";
import { useCart } from "@/store/cart";
import { useHomeLayout } from "@/store/homeLayout";
import { useHomeSummary } from "@/store/homeSummary";
import { usePushPrompt } from "@/store/pushPrompt";
import { useSession } from "@/store/session";

const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: mockPush, replace: jest.fn(), back: jest.fn() },
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

// The legal notice stands in for "the slot's fallback notice": its own store is tested elsewhere.
jest.mock("@/components/legal/LegalNoticeBanner", () => ({
  LegalNoticeBanner: () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text>Legal notice</Text>;
  },
  useLegalNoticeShowing: () => true,
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    listOrders: jest.fn(async () => []),
    listCatalog: jest.fn(async () => []),
    getProductCategories: jest.fn(async () => []),
    getCart: jest.fn(async () => null),
    getHomeSummary: jest.fn(async () => null),
    getFeaturedPrints: jest.fn(async () => ({ items: [] })),
    saveAccountThemePreference: jest.fn(async (value: string) => value),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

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
  clearRecentOrders();
  mockPush.mockClear();
  useHomeLayout.setState({ notice: null, featuredCount: null });
  usePushPrompt.setState({ ordersSeen: null });
  api.getFeaturedPrints.mockReset();
  api.getFeaturedPrints.mockResolvedValue({ items: [] });
  useHomeSummary.getState().clear();
  api.listOrders.mockReset();
  api.listOrders.mockResolvedValue([]);
  api.getHomeSummary.mockReset();
  api.getHomeSummary.mockRejectedValue(new Error("offline"));
  useCart.getState().reset();
  useSession.setState({
    user: {
      id: "user_1",
      name: "Rina Cruz",
      email: "rina@example.com",
      role: "client",
      accountType: "business",
      orgName: "Cruz Signs",
    },
    token: "tok_test",
  } as never);
});



// The orders Home shows, driven by the test: a return to Home after an order changed
// reads them again, so they go back to "not known yet" before they land.
const mockVisible: { orders: never[] | null } = { orders: [] };
jest.mock("@/hooks/useVisibleOrders", () => ({
  useVisibleOrders: () => ({ orders: mockVisible.orders, updating: false }),
}));

// prodqa 1206 (Light Home): back on Home after an order changed, the room held while the
// read was out stayed as a blank band over Featured prints and pushed the categories under the tab bar.
it("lets go of the held room again on a later visit, once the notice has landed", async () => {
  useHomeLayout.setState({ notice: { owner: "user_1", height: 140 } });
  mockVisible.orders = null;
  const view = await renderInSafeArea(<HomeScreen />);
  mockVisible.orders = [];
  await view.rerender(<HomeScreen />);
  expect(await screen.findByText("Legal notice")).toBeTruthy();
  const floor = () => StyleSheet.flatten(screen.getByTestId("home-notice-room").props.style).minHeight as number;
  fireEvent(screen.getByTestId("home-notice"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 72 } } });
  await waitFor(() => expect(floor()).toBe(0), { timeout: 2000 });
  // The return visit holds the 72 actually measured, never the old 140.
  mockVisible.orders = null;
  await view.rerender(<HomeScreen />);
  expect(screen.getByTestId("home-notice-pending", { includeHiddenElements: true })).toHaveStyle({ height: 72 });
  mockVisible.orders = [];
  await view.rerender(<HomeScreen />);
  expect(await screen.findByText("Legal notice")).toBeTruthy();
  expect(floor()).toBe(0);
});
