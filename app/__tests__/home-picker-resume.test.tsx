import { render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import HomeScreen from "@/app/(tabs)/home";
import { clearRecentOrders } from "@/lib/recentOrders";
import { resetServerClock } from "@/lib/serverClock";
import { useCart } from "@/store/cart";
import { useHomeLayout } from "@/store/homeLayout";
import { useHomeSummary } from "@/store/homeSummary";
import { usePushPrompt } from "@/store/pushPrompt";
import { useRequestDraft } from "@/store/requestDraft";
import { acceptedOrder, QR_OPTION } from "@/test/acceptFirstFixtures";
import { killedBehindPicker } from "@/test/pickerResumeHarness";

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

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    listOrders: jest.fn(),
    listCatalog: jest.fn(async () => []),
    getProductCategories: jest.fn(async () => []),
    getCart: jest.fn(async () => null),
    getHomeSummary: jest.fn(async () => null),
    getFeaturedPrints: jest.fn(async () => ({ items: [] })),
    getOrder: jest.fn(),
    saveAccountThemePreference: jest.fn(async (value: string) => value),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

function renderInSafeArea(ui: ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}
      >
        {children}
      </SafeAreaProvider>
    ),
  });
}

// gridgo-client#548: the actual Home screen, after Android closed GRIDGO behind the
// Express receipt picker. No presses.

it("shows the payment card while the orders read is still out and over the retired-draft notice, and opens nothing by itself", async () => {
  clearRecentOrders();
  resetServerClock(0, true);
  useHomeLayout.setState({ notice: null, featuredCount: null });
  usePushPrompt.setState({ ordersSeen: null });
  useHomeSummary.getState().clear();
  useCart.getState().reset();
  api.getHomeSummary.mockRejectedValue(new Error("offline"));
  api.listOrders.mockReturnValue(new Promise(() => undefined));
  api.getOrder.mockResolvedValue(acceptedOrder([QR_OPTION]));
  await killedBehindPicker();
  useRequestDraft.setState({ retiredNotice: true } as never);

  await renderInSafeArea(<HomeScreen />);

  expect(await screen.findByText("Finish paying for your Express order")).toBeTruthy();
  expect(screen.getByText(/^Pay within 4:\d\d\./)).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
});
