import { render, screen, within } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import HomeScreen from "@/app/(tabs)/home";
import { clearRecentOrders } from "@/lib/recentOrders";
import { resetServerClock } from "@/lib/serverClock";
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


// Review of #555 (B3): Home stops leading with an Express payment the moment its window closes, not a minute later.
it("lets go of an Express payment as its window closes", async () => {
  mockResume.view = null;
  resetServerClock(0, true);
  const payBy = new Date(Date.now() + 1500).toISOString();
  api.listOrders.mockResolvedValue([
    { id: "ord_fix", title: "Flyers to fix", state: "client_correction", fulfillmentMode: "delivery", createdAt: "2026-09-01T00:00:00Z", updatedAt: "2026-09-01T00:00:00Z" },
    {
      id: "ord_pay",
      title: "Docs to pay",
      state: "awaiting_initial_payment",
      fulfillmentMode: "pickup",
      createdAt: "2026-09-02T00:00:00Z",
      updatedAt: "2026-09-02T00:00:00Z",
      payments: { initial: { amountMinor: 690, status: "not_submitted" } },
      expressOrder: { status: "accepted", paymentTiming: "after_acceptance", payBy },
    },
  ]);
  await renderInSafeArea(<HomeScreen />);
  const notice = await screen.findByTestId("home-notice");
  expect(within(notice).getByText(/Docs to pay/)).toBeTruthy();
  expect(await within(screen.getByTestId("home-notice")).findByText(/Flyers to fix/, {}, { timeout: 4000 })).toBeTruthy();
  expect(within(screen.getByTestId("home-notice")).queryByText(/Docs to pay/)).toBeNull();
});
