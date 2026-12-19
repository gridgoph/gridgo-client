import { act, render } from "@testing-library/react-native";
import { AppState } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import HomeScreen from "@/app/(tabs)/home";
import * as api from "@/lib/api";
import { invalidate, noteChangeSent } from "@/lib/live";
import { clearRecentOrders } from "@/lib/recentOrders";
import { useCart } from "@/store/cart";
import { useHomeLayout } from "@/store/homeLayout";
import { useHomeSummary } from "@/store/homeSummary";
import { useRequestDraft } from "@/store/requestDraft";
import { useSession } from "@/store/session";

/**
 * Coming back to Home a moment after leaving it sent every Home read again
 * (the UX review of 19 Dec counted 9 requests on each return). A return within
 * seconds of a full read, with nothing sent and nothing announced, now reuses
 * what Home holds; anything that could have changed it still reads at once.
 */

let mockFocused = true;
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual("react");
    const focused = mockFocused;
    useEffect(() => (focused ? effect() : undefined), [effect, focused]);
  },
}));

const mockUser = { id: "user_1", name: "Rina Cruz", email: "rina@example.com", role: "client", accountType: "individual" };

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listOrders: jest.fn(async () => []),
  getFeaturedPrints: jest.fn(async () => ({ items: [] })),
  getProductCategories: jest.fn(async () => []),
  getHomeSummary: jest.fn(async () => null),
  getTesterProgram: jest.fn(async () => ({ enrolled: false })),
  listNotifications: jest.fn(async () => ({ notifications: [], snapshot: null })),
  getSeasonWindows: jest.fn(async () => ({ windows: [], banners: [] })),
  getAccount: jest.fn(async () => mockUser),
}));

const counted = [
  api.listOrders,
  api.getFeaturedPrints,
  api.getProductCategories,
  api.getHomeSummary,
  api.getTesterProgram,
  api.listNotifications,
  api.getSeasonWindows,
  api.getAccount,
].map((read) => jest.mocked(read as (...args: never[]) => unknown));

/** Every request Home has sent: the reads named above, and anything else that reached the network. */
function requests(): number {
  return counted.reduce((sum, read) => sum + read.mock.calls.length, 0) + jest.mocked(global.fetch).mock.calls.length;
}

const advance = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

async function openHome() {
  const home = await render(<HomeScreen />, {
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
  await advance(200);
  return home;
}

async function leaveAndReturn(home: Awaited<ReturnType<typeof openHome>>, away: () => void | Promise<void>) {
  mockFocused = false;
  await home.rerender(<HomeScreen />);
  await away();
  mockFocused = true;
  await home.rerender(<HomeScreen />);
  await advance(200);
}

beforeEach(() => {
  jest.useFakeTimers();
  mockFocused = true;
  clearRecentOrders();
  Object.defineProperty(AppState, "currentState", { configurable: true, value: "active" });
  counted.forEach((read) => read.mockClear());
  useHomeLayout.setState({ notice: null, featuredCount: null });
  useHomeSummary.getState().clear();
  useRequestDraft.getState().reset();
  useCart.getState().reset();
  useCart.setState({ hydrated: true });
  useSession.setState({ user: mockUser } as never);
});

afterEach(() => jest.useRealTimers());

it("sends nothing on a return within seconds, and everything again once something could have changed", async () => {
  const home = await openHome();
  const onOpen = requests();
  expect(onOpen).toBeGreaterThanOrEqual(8);

  // A look at another screen and back, three seconds later.
  await leaveAndReturn(home, () => advance(3_000));
  expect(requests() - onOpen).toBe(0);

  // The client did something while away: Home reads again.
  const beforeChange = requests();
  await leaveAndReturn(home, () => noteChangeSent());
  const perRefresh = requests() - beforeChange;
  expect(perRefresh).toBeGreaterThanOrEqual(8);

  // GRIDGO announced a change to the orders while Home was covered.
  const beforeHint = requests();
  await leaveAndReturn(home, () => invalidate("orders"));
  expect(requests() - beforeHint).toBeGreaterThanOrEqual(8);

  // And a return after the window reads again, as every return used to.
  const beforeLate = requests();
  await leaveAndReturn(home, () => advance(10_001));
  expect(requests() - beforeLate).toBeGreaterThanOrEqual(8);
});
