import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import HomeScreen from "@/app/(tabs)/home";
import { clearRecentOrders } from "@/lib/recentOrders";
import { useCart } from "@/store/cart";
import { useHomeLayout } from "@/store/homeLayout";
import { useHomeSummary } from "@/store/homeSummary";
import { usePushPrompt } from "@/store/pushPrompt";
import { useSession } from "@/store/session";

const mockPush = jest.fn();
const mockNavigate = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: mockPush, replace: jest.fn(), back: jest.fn(), navigate: mockNavigate },
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn(), navigate: mockNavigate }),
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


const mockResume: { view: { title: string; line: string; orderId: string } | null } = { view: null };
jest.mock("@/components/PickerResumeCard", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text } = require("react-native");
  return {
    usePickerResumeCard: () => mockResume.view,
    PickerResumeCard: ({ view }: { view: { title: string } }) => <Text>{view.title}</Text>,
  };
});

const correction = (id: string) => ({
  id,
  title: `Flyers ${id}`,
  state: "client_correction",
  fulfillmentMode: "delivery",
  createdAt: "2026-09-01T00:00:00Z",
  updatedAt: "2026-09-01T00:00:00Z",
});

// Review of #555 (B3). Presses once, in the last test.
it("keeps the count of jobs that need the client under the payment-resume card", async () => {
  mockResume.view = { title: "Finish paying", line: "Pay within 3:00", orderId: "express_1" };
  api.listOrders.mockResolvedValue([correction("ord_1")]);
  await renderInSafeArea(<HomeScreen />);
  expect(await screen.findByText("1 more job needs you")).toBeTruthy();
  expect(screen.getByText("Finish paying")).toBeTruthy();
});

it("opens Orders on the jobs that need the client", async () => {
  mockResume.view = null;
  api.listOrders.mockResolvedValue([correction("ord_1"), correction("ord_2")]);
  await renderInSafeArea(<HomeScreen />);
  fireEvent.press(await screen.findByText("1 more job needs you"));
  expect(mockNavigate).toHaveBeenCalledWith({ pathname: "/(tabs)/orders", params: expect.objectContaining({ filter: "needs_you" }) });
});
