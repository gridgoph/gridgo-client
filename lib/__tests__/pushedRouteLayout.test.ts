import { serviceHeaderRight } from "@/components/orderFlow/ServiceHeaderActions";
import { ExpressHeaderActions } from "@/components/express/ExpressChrome";
import { createElement, type ReactNode } from "react";
import { act, render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";

import * as api from "@/lib/api";
import { useLegalGate } from "@/hooks/useLegalGate";
import { LEGAL_FIRST_READ_MS, useLegalConsent } from "@/store/legalConsent";
import RootLayout from "@/app/_layout";
import { foundingUserHeaderRight } from "@/components/FoundingUserHeaderActions";
import { themeHeaderRight } from "@/lib/navigationHeaders";
import { PushedHeaderActions } from "@/components/PushedHeaderActions";
import { PushedStackHeader } from "@/components/PushedStackHeader";
import { clearLegalGate } from "@/test/legalGate";
import { TABS } from "@/constants/tabs";
import { colors, typography } from "@/constants/theme";

let mockUser: { id: string } | null = null;

jest.mock("@/global.css", () => ({}));
jest.mock("@clerk/expo", () => ({
  ClerkProvider: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@clerk/expo/token-cache", () => ({ tokenCache: {} }));
jest.mock("@/lib/clerkAuth", () => ({ resolveClerkPublishableKey: () => "test" }));
jest.mock("@/store/session", () => ({
  useSession: (select: (state: { user: typeof mockUser }) => unknown) => select({ user: mockUser }),
}));
jest.mock("@/hooks/useTheme", () => ({
  useThemeName: () => "dark",
  useThemeColors: () => jest.requireActual("@/constants/theme").colors.dark,
}));
jest.mock("@/hooks/useAppFonts", () => ({ useAppFonts: jest.fn(() => true) }));
jest.mock("@/hooks/useClerkApiSession", () => ({ useClerkApiSession: jest.fn() }));
jest.mock("@/hooks/useClientPreferences", () => ({ useClientPreferences: jest.fn() }));
jest.mock("@/hooks/useLegalGate", () => ({ useLegalGate: jest.fn() }));
jest.mock("@/hooks/usePushNotifications", () => ({ usePushNotifications: jest.fn() }));
jest.mock("@/hooks/useLiveNotifications", () => ({ useLiveNotifications: jest.fn() }));
jest.mock("@/hooks/useSupportChatUnread", () => ({ useSupportChatUnread: jest.fn() }));
jest.mock("@/hooks/useGridgoCharges", () => ({ useGridgoCharges: jest.fn() }));
jest.mock("@/hooks/useAppUpdateCheck", () => ({ useAppUpdateCheck: jest.fn() }));
jest.mock("@/components/BrandIntro", () => ({ BrandIntro: () => null }));
jest.mock("@/store/theme", () => ({ useThemeStore: jest.fn() }));
jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(),
  hideAsync: jest.fn(),
}));
jest.mock("expo-system-ui", () => ({ setBackgroundColorAsync: jest.fn() }));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("react-native-gesture-handler", () => ({
  GestureHandlerRootView: jest.requireActual("react-native").View,
}));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("react-native-safe-area-context/jest/mock").default,
);
jest.mock("expo-router/react-navigation", () => ({
  getFocusedRouteNameFromRoute: jest.requireActual("expo-router/react-navigation").getFocusedRouteNameFromRoute,
  DarkTheme: { colors: {} },
  DefaultTheme: { colors: {} },
  ThemeProvider: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("expo-router", () => {
  const React = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  const Stack = (props: object) => React.createElement(View, { ...props, testID: "root-stack" });
  Stack.Screen = function StackScreen(props: { name: string }) {
    return React.createElement(View, { ...props, testID: `route:${props.name}` });
  };
  Stack.Protected = function StackProtected({ guard, children }: { guard: boolean; children: ReactNode }) {
    return guard ? children : null;
  };
  return { Stack, useSegments: () => [] };
});

describe("pushed route layout contract", () => {
  beforeEach(() => clearLegalGate("client"));

  it("pushes every screen onto the root stack, never a nested one", () => {
    // iOS draws a back item only for a screen below it in the same stack, so a
    // nested stack's first screen gets an empty slot where the chevron belongs
    // — what gridgo-supplier's job and listing screens shipped with. The tab
    // shell is the one nested navigator, and nothing is pushed inside it.
    const { readdirSync, statSync } = jest.requireActual<typeof import("node:fs")>("node:fs");
    const { join } = jest.requireActual<typeof import("node:path")>("node:path");
    const layouts = (function find(dir: string, prefix: string): string[] {
      return readdirSync(dir).flatMap((entry) => {
        const path = join(dir, entry);
        if (entry === "__tests__") return [];
        if (statSync(path).isDirectory()) return find(path, `${prefix}${entry}/`);
        return entry === "_layout.tsx" ? [`${prefix}${entry}`] : [];
      });
    })(join(__dirname, "../../app"), "");
    expect(layouts.sort()).toEqual(["(tabs)/_layout.tsx", "_layout.tsx"]);
  });


  it.each([
    ["ios", "transparentModal"],
    ["android", "formSheet"],
  ])("presents the proof-change sheet on %s as a %s", async (os, presentation) => {
    // iOS 26 floats a part-height form sheet short of the screen bottom, so
    // iOS draws its own edge-to-edge surface over a transparent modal.
    mockUser = { id: "client" };
    jest.replaceProperty(Platform, "OS", os as typeof Platform.OS);
    try {
      await render(createElement(RootLayout));
      expect(screen.getByTestId("route:order/request-changes").props.options.presentation).toBe(presentation);
    } finally {
      jest.restoreAllMocks();
    }
  });

  it("opens Home's Docs circle as an ordinary pushed screen, never a hidden tab", async () => {
    // As a tab it swapped in with no slide, kept the tab bar, drew its own back
    // arrow and had no iPhone swipe back: unlike every screen it leads to.
    mockUser = { id: "client" };
    await render(createElement(RootLayout));
    const docs = screen.getByTestId("route:docs").props.options;
    expect(docs.title).toBe("Docs");
    expect(docs.headerShown).not.toBe(false);
    expect(docs.presentation).toBeUndefined();
    expect(docs.animation).toBeUndefined();
    expect(docs.headerBackButtonDisplayMode).toBe("minimal");

    const { existsSync } = jest.requireActual<typeof import("node:fs")>("node:fs");
    const { join } = jest.requireActual<typeof import("node:path")>("node:path");
    expect(existsSync(join(__dirname, "../../app/docs.tsx"))).toBe(true);
    expect(existsSync(join(__dirname, "../../app/(tabs)/docs.tsx"))).toBe(false);
    expect(TABS.map((tab) => tab.name)).not.toContain("docs");
  });

  // iOS 26 draws a glass circle around any header item, even one that renders nothing.
  it.each([
    ["signed out", false, true, ["legal/[versionId]", "(auth)/login", "(auth)/signup", "(auth)/finish-sign-in"]],
    ["waiting on terms", true, false, ["legal/[versionId]", "legal/index", "privacy/index", "privacy/request", "delete-account"]],
  ])("leaves no empty header button on iPhone while %s", async (_when, signedIn, clear, routes) => {
    mockUser = signedIn ? { id: "client" } : null;
    if (!clear) useLegalConsent.setState({ status: "blocked" });
    jest.replaceProperty(Platform, "OS", "ios");
    try {
      await render(createElement(RootLayout));
      for (const route of routes) {
        expect([route, screen.getByTestId(`route:${route}`).props.options.headerRight]).toEqual([route, undefined]);
      }
    } finally {
      jest.restoreAllMocks();
    }
  });

  it("keeps the bell on those screens once the inbox is open", async () => {
    mockUser = { id: "client" };
    jest.replaceProperty(Platform, "OS", "ios");
    try {
      await render(createElement(RootLayout));
      expect(screen.getByTestId("route:legal/[versionId]").props.options.headerRight).toEqual(expect.any(Function));
      expect(screen.getByTestId("route:privacy/index").props.options.headerRight).toEqual(expect.any(Function));
    } finally {
      jest.restoreAllMocks();
    }
  });

  it.each([false, true])("configures reachable headers with signedIn=%s", async (signedIn) => {
    mockUser = signedIn ? { id: "client" } : null;
    jest.replaceProperty(Platform, "OS", "android");
    try {
      await render(createElement(RootLayout));
      const defaults = screen.getByTestId("root-stack").props.screenOptions;
      expect(defaults.statusBarTranslucent).toBe(true);
      expect(defaults.headerStyle.backgroundColor).toBe(colors.dark.canvas);
      expect(defaults.headerTitleStyle.fontFamily).toBe(typography.h3.fontFamily);

      const routes = screen.getAllByTestId(/^route:/);
      expect(routes.map((route) => route.props.name)).toEqual(expect.arrayContaining(
        signedIn
          ? ["(tabs)", "request/category", "request/[category]", "order/[id]", "settings", "design-system"]
          : ["(auth)/welcome", "(auth)/login", "(auth)/signup"],
      ));
      // A route may compute its options from its route (the tab shell, the category header).
      const optionsOf = (route: (typeof routes)[number]) =>
        typeof route.props.options === "function"
          ? route.props.options({ route: { name: route.props.name, params: {} } })
          : route.props.options;
      const pushed = routes.filter((route) => optionsOf(route).headerShown !== false);
      expect(pushed.length).toBeGreaterThan(0);
      for (const route of pushed) {
        const options = { ...defaults, ...optionsOf(route) };
        expect(options.title.trim().length).toBeGreaterThan(0);
        expect(options.headerBackButtonDisplayMode).toBe("minimal");
        expect(options.statusBarTranslucent).toBe(true);
        expect(options.header).toBe(PushedStackHeader);
        // Conversation headers reserve this space for chat controls.
        if (["chat/index", "chat/[thread]", "order/shop-chat", "order/delivery-chat"].includes(route.props.name)) {
          expect(options.headerRight).toBeUndefined();
          continue;
        }
        // Other pushed screens carry the bell (#230), except the inbox it opens.
        // Express puts its pill in front of the same actions; Founding User
        // drops them on Quest complete (client#571) behind one stable component.
        expect(options.headerRight).toBe(
          route.props.name === "inbox"
            ? themeHeaderRight
            : route.props.name.startsWith("express/")
              ? ExpressHeaderActions
              : route.props.name === "founding-tester" || route.props.name === "mission"
                ? foundingUserHeaderRight
                : route.props.name === "services"
                  ? serviceHeaderRight
                  : PushedHeaderActions,
        );
      }
      if (signedIn) {
        expect(screen.getByTestId("route:inbox").props.options.title).toBe("Alerts");
        expect(screen.getByTestId("route:request/category").props.options.title).toBe("New request");
        // GRIDGO matches the job; the client never chooses the shop.
        expect(screen.getByTestId("route:request/match").props.options.title).toBe("Your match");
        const shell = screen.getByTestId("route:(tabs)").props.options;
        expect(shell({ route: { name: "(tabs)" } }).headerShown).toBe(false);
        // The shell's title is a pushed screen's back label: "Orders, back",
        // never "GRIDGO, back" (dev end-to-end run, 6 Dec, shot 209).
        expect(shell({ route: { name: "(tabs)" } }).title).toBe("Home");
        const onOrders = { name: "(tabs)", state: { index: 1, routes: [{ name: "home" }, { name: "orders" }] } };
        expect(shell({ route: onOrders }).title).toBe("Orders");
      } else {
        expect(screen.getByTestId("route:(auth)/login").props.options.title).toBe("Sign in");
        expect(screen.getByTestId("route:(auth)/signup").props.options.title).toBe("Sign up");
        expect(screen.getByTestId("route:(auth)/welcome").props.options.headerShown).toBe(false);
      }
    } finally {
      jest.restoreAllMocks();
    }
  });
});

describe("root layout for a direct Home link", () => {
  beforeEach(() => {
    useLegalConsent.setState({ userId: "previous-client", status: "clear" });
    mockUser = { id: "current-client" };
    jest.mocked(useLegalGate).mockImplementation(jest.requireActual("@/hooks/useLegalGate").useLegalGate);
  });

  afterEach(() => {
    jest.mocked(useLegalGate).mockReset();
    jest.restoreAllMocks();
  });

  it("only registers the tabs once this client's legal read confirms consent", async () => {
    let finish!: (answer: api.LegalPending) => void;
    jest.spyOn(api, "getLegalPending").mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await render(createElement(RootLayout));
    expect(screen.queryByTestId("route:(tabs)")).toBeNull();
    expect(screen.getByTestId("route:legal/index")).toBeTruthy();
    expect(screen.getByTestId("route:privacy/request")).toBeTruthy();
    await act(() => finish({ blocking: false, pending: [], notices: [] }));
    expect(screen.getByTestId("route:(tabs)")).toBeTruthy();
  });

  it("keeps a confirmed client's order mounted during a slow and failed foreground recheck", async () => {
    jest.useFakeTimers();
    try {
      const read = jest.spyOn(api, "getLegalPending").mockResolvedValue({ blocking: false, pending: [], notices: [] });
      await render(createElement(RootLayout));
      const order = screen.getByTestId("route:order/[id]");
      let fail!: (error: Error) => void;
      read.mockReturnValueOnce(new Promise((_resolve, reject) => { fail = reject; }));
      const refresh = useLegalConsent.getState().load("current-client");
      await act(() => jest.advanceTimersByTime(LEGAL_FIRST_READ_MS));
      expect(screen.getByTestId("route:order/[id]")).toBe(order);
      await act(async () => { fail(new Error("offline")); await refresh; });
      expect(screen.getByTestId("route:order/[id]")).toBe(order);
      expect(screen.queryByTestId("route:legal/review")).toBeNull();
      read.mockResolvedValueOnce({ blocking: true, pending: [{ id: "terms-v2" } as api.LegalVersion], notices: [] });
      await act(() => useLegalConsent.getState().load("current-client"));
      expect(screen.queryByTestId("route:order/[id]")).toBeNull();
      expect(screen.getByTestId("route:legal/review")).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps Home closed through a timeout and a late blocking answer", async () => {
    jest.useFakeTimers();
    try {
      let finish!: (answer: api.LegalPending) => void;
      jest.spyOn(api, "getLegalPending").mockReturnValue(new Promise((resolve) => { finish = resolve; }));
      await render(createElement(RootLayout));
      await act(() => jest.advanceTimersByTime(LEGAL_FIRST_READ_MS));
      expect(useLegalConsent.getState().status).toBe("slow");
      expect(screen.queryByTestId("route:(tabs)")).toBeNull();
      expect(screen.getByTestId("route:legal/review")).toBeTruthy();
      await act(() => finish({ blocking: true, pending: [{ id: "terms-v2" } as api.LegalVersion], notices: [] }));
      expect(useLegalConsent.getState().status).toBe("blocked");
      expect(screen.queryByTestId("route:(tabs)")).toBeNull();
      expect(screen.queryByTestId("route:order/[id]")).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});
