import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { AccessibilityInfo, StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import HomeScreen from "@/app/(tabs)/home";
import { clearRecentOrders } from "@/lib/recentOrders";
import { useCart } from "@/store/cart";
import { pendingNoticeRoom, useHomeLayout } from "@/store/homeLayout";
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

/**
 * Home is one screen (client#335): a search that greets the client, Featured
 * Prints, the five families as illustrated buttons, the smart tile and Express.
 * The job lists live on Orders.
 */
describe("Home on one screen", () => {
  // UX review C-01: the legal notice flashed up and was swapped for a job waiting on the client.
  it("holds the notice slot until the orders read says what goes there", async () => {
    let settle: (orders: never[]) => void = () => {};
    api.listOrders.mockReturnValue(new Promise((resolve) => (settle = resolve)));
    await renderInSafeArea(<HomeScreen />);
    expect(screen.queryByText("Legal notice")).toBeNull();
    settle([]);
    expect(await screen.findByText("Legal notice")).toBeTruthy();
    expect(screen.queryByTestId("home-notice-pending", { includeHiddenElements: true })).toBeNull();
  });

  // Review of #517: an empty slot while orders load let "Shop by category"
  // jump 128 px when the notice landed. On a first visit the slot now holds
  // the card already known to be coming, unseen under a skeleton, at its own height.
  it("holds the coming notice's own room while the orders read is out, unseen", async () => {
    api.listOrders.mockReturnValue(new Promise(() => {}));
    await renderInSafeArea(<HomeScreen />);
    expect(screen.getByTestId("home-notice-pending", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText("Legal notice", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText("Legal notice")).toBeNull();
  });

  // Re-check of #517: a smaller notice landing in a larger held room pulled
  // the rows under it up; then an empty band under it pushed the Express tile
  // under the tab bar; then easing the room to zero spent the visible part
  // (held room down to the card) in the curve's first frames, a 47 px jump.
  // Only the surplus moves now: from the held room to the card's own height.
  it("eases only the surplus room, from the held height down to the card's own", async () => {
    useHomeLayout.setState({ notice: { owner: "user_1", height: 140 } });
    let settle: (orders: never[]) => void = () => {};
    api.listOrders.mockReturnValue(new Promise((resolve) => (settle = resolve)));
    await renderInSafeArea(<HomeScreen />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    await act(async () => settle([]));
    expect(await screen.findByText("Legal notice")).toBeTruthy();
    const floor = () => StyleSheet.flatten(screen.getByTestId("home-notice-room").props.style).minHeight as number;
    // Held until the card has a height to ease to.
    expect(floor()).toBe(140);
    fireEvent(screen.getByTestId("home-notice"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 72 } } });
    const seen: number[] = [];
    await waitFor(
      () => {
        seen.push(floor());
        expect(seen[seen.length - 1]).toBe(0);
      },
      { timeout: 2000, interval: 10 },
    );
    // Until it lets go (the card then holds its own 72), every step is between
    // the held room and the card, going down, with steps in between.
    const easing = seen.slice(0, -1);
    easing.forEach((value) => expect(value).toBeGreaterThanOrEqual(72));
    easing.forEach((value) => expect(value).toBeLessThanOrEqual(140));
    easing.slice(1).forEach((value, index) => expect(value).toBeLessThanOrEqual(easing[index]));
    expect(easing.some((value) => value > 72 && value < 140)).toBe(true);
  });

  // Re-check of #517: Tab reached the unseen card's links on web.
  it("keeps the unseen card that holds the room out of touch and the accessibility tree", async () => {
    api.listOrders.mockReturnValue(new Promise(() => {}));
    await renderInSafeArea(<HomeScreen />);
    const pending = screen.getByTestId("home-notice-pending", { includeHiddenElements: true });
    expect(pending.props.pointerEvents).toBe("none");
    expect(pending.props.accessibilityElementsHidden).toBe(true);
    expect(pending.props.importantForAccessibility).toBe("no-hide-descendants");
  });

  it("holds the height the account's notice took last time", async () => {
    useHomeLayout.setState({ notice: { owner: "user_1", height: 72 } });
    api.listOrders.mockReturnValue(new Promise(() => {}));
    await renderInSafeArea(<HomeScreen />);
    expect(StyleSheet.flatten(screen.getByTestId("home-notice-pending", { includeHiddenElements: true }).props.style).height).toBe(72);
  });

  it("holds no room when the account's slot was empty last time, nor another account's height", async () => {
    useHomeLayout.setState({ notice: { owner: "user_1", height: 0 } });
    api.listOrders.mockReturnValue(new Promise(() => {}));
    await renderInSafeArea(<HomeScreen />);
    expect(screen.queryByTestId("home-notice-pending", { includeHiddenElements: true })).toBeNull();
    expect(pendingNoticeRoom({ owner: "user_2", height: 0 }, "user_1", true)).toBe("fallback");
    expect(pendingNoticeRoom(null, "user_1", false)).toBe(0);
  });

  it("draws no featured skeleton while the read is out when GRIDGO had none curated", async () => {
    useHomeLayout.setState({ featuredCount: 0 });
    api.getFeaturedPrints.mockReturnValue(new Promise(() => {}));
    await renderInSafeArea(<HomeScreen />);
    expect(screen.queryByTestId("featured-waiting")).toBeNull();
    expect(screen.queryByTestId("featured-prints")).toBeNull();
  });

  it("keeps the featured skeleton while the read is out when the last read had prints", async () => {
    useHomeLayout.setState({ featuredCount: 4 });
    api.getFeaturedPrints.mockReturnValue(new Promise(() => {}));
    await renderInSafeArea(<HomeScreen />);
    expect(screen.getByTestId("featured-waiting")).toBeTruthy();
  });

  // Review of UX finding C-25: the notification ask waits for a sent order.
  it("tells the notification ask that a client with only drafts has sent nothing", async () => {
    api.listOrders.mockResolvedValue([{ id: "ord_draft", title: "Flyers", state: "draft", createdAt: "2026-09-01T00:00:00Z" }]);
    await renderInSafeArea(<HomeScreen />);
    await waitFor(() => expect(usePushPrompt.getState().ordersSeen).toEqual({ userId: "user_1", count: 0 }));
  });

  it("never stamps a late orders read on the account that signed in since", async () => {
    let settle: (orders: unknown[]) => void = () => {};
    api.listOrders.mockReturnValueOnce(new Promise((resolve) => (settle = resolve)));
    api.listOrders.mockReturnValue(new Promise(() => {}));
    await renderInSafeArea(<HomeScreen />);
    await act(async () => {
      useSession.setState({ user: { ...useSession.getState().user, id: "user_2" } } as never);
    });
    await act(async () => {
      settle([{ id: "ord_old", title: "Old job", state: "completed", createdAt: "2026-09-01T00:00:00Z" }]);
    });
    expect(usePushPrompt.getState().ordersSeen).toBeNull();
  });

  it("greets the client by first name in the search", async () => {
    await renderInSafeArea(<HomeScreen />);
    expect(await screen.findByPlaceholderText("Hello Rina, what are we printing?")).toBeTruthy();
  });

  it("draws the families as illustrated buttons and keeps job lists off Home", async () => {
    await renderInSafeArea(<HomeScreen />);

    expect(await screen.findByLabelText("Marketing & promotional collateral")).toBeTruthy();
    expect(screen.getByText("Marketing")).toBeTruthy();
    expect(screen.getByText("Docs")).toBeTruthy();
    expect(screen.getByRole("header", { name: "Shop by category" })).toBeTruthy();
    expect(screen.queryByText("IN PROGRESS")).toBeNull();
    expect(screen.queryByText("RECENTLY FINISHED")).toBeNull();
    expect(screen.queryByText("START YOUR FIRST PRINT")).toBeNull();
  });

  // client#441: the Express tile took Reorder's place, past orders or not.
  it("puts the Express tile where Reorder was", async () => {
    api.listOrders.mockResolvedValue([
      { id: "ord_new", title: "Event tarpaulin", state: "completed", createdAt: "2026-09-01T00:00:00Z" },
    ]);
    await renderInSafeArea(<HomeScreen />);
    expect(await screen.findByLabelText("Express. Print your docs now")).toBeTruthy();
    expect(screen.queryByLabelText("Reorder Event tarpaulin")).toBeNull();
  });

  it("shows the smart tile GRIDGO's summary names", async () => {
    api.getHomeSummary.mockResolvedValue({
      serverTime: "2026-11-02T08:00:00.000Z",
      tile: "active_order",
      missions: null,
      activeOrder: {
        orderId: "ord_1", state: "production", step: 2, stepKey: "printing", stepCount: 4,
        fulfillmentMode: "delivery", basketId: null, awaitingPayment: false,
        // A promise still ahead of the real clock: a passed one reads "Was due" (UX review C-24).
        promisedAt: "2099-11-04T09:00:00.000Z", statusAt: "2026-11-02T03:10:00.000Z",
        time: { kind: "promised", at: "2099-11-04T09:00:00.000Z" },
      },
      activeOrderCount: 1,
      testerVoucher: null,
      bugReport: { rewardAvailable: false, amountMinor: 1500 },
    });
    await renderInSafeArea(<HomeScreen />);
    expect(await screen.findByLabelText(/^Your order, Printing, Ready by Wed/)).toBeTruthy();
    expect(screen.getByText(/^Ready by Wed/)).toBeTruthy();
  });

  // Reduce motion: the surplus room goes at once instead of easing. Last in the
  // file because it fires an event (see AGENTS.md on RNTL's press budget).
  it("drops the surplus room at once when the phone asks for reduced motion", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    useHomeLayout.setState({ notice: { owner: "user_1", height: 140 } });
    let settle: (orders: never[]) => void = () => {};
    api.listOrders.mockReturnValue(new Promise((resolve) => (settle = resolve)));
    await renderInSafeArea(<HomeScreen />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    await act(async () => settle([]));
    expect(await screen.findByText("Legal notice")).toBeTruthy();
    fireEvent(screen.getByTestId("home-notice"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 72 } } });
    const seen: number[] = [];
    await waitFor(
      () => {
        seen.push(StyleSheet.flatten(screen.getByTestId("home-notice-room").props.style).minHeight as number);
        expect(seen[seen.length - 1]).toBe(0);
      },
      { timeout: 2000, interval: 5 },
    );
    // Straight from the held room to released: no step in between.
    expect(seen.filter((value) => value !== 140 && value !== 0)).toEqual([]);
  });
});
