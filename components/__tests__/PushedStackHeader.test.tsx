import { render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Platform, StyleSheet, type StyleProp, type ViewStyle } from "react-native";

import { PushedStackHeader } from "@/components/PushedStackHeader";
import { pushedScreenOptions } from "@/lib/navigationHeaders";
import { useNotifications } from "@/store/notifications";
import { clearLegalGate } from "@/test/legalGate";
import { useSession } from "@/store/session";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

const mockInsets = { top: 48, right: 0, bottom: 0, left: 0 };
const headerProps: {
  headerStatusBarHeight?: number;
  title?: string;
  headerRightContainerStyle?: StyleProp<ViewStyle>;
  headerTitleContainerStyle?: StyleProp<ViewStyle>;
}[] = [];

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => mockInsets,
}));

jest.mock("expo-router/react-navigation", () => {
  const React = jest.requireActual("react");
  const { Text, View } = jest.requireActual("react-native");
  return {
    HeaderTitle: Text,
    getHeaderTitle: (options: { title?: string }, name: string) => options.title ?? name,
    Header: (props: { headerStatusBarHeight?: number; title?: string; headerTitle?: (props: { children?: string }) => ReactNode; headerRight?: () => ReactNode }) => {
      headerProps.push(props);
      return <View testID="pushed-stack-header">{props.headerTitle?.({ children: props.title })}{props.headerRight?.()}</View>;
    },
  };
});

describe("PushedStackHeader", () => {
  beforeEach(() => {
    headerProps.length = 0;
  });

  it("applies the status inset once as headerStatusBarHeight", async () => {
    await render(
      <PushedStackHeader
        options={{ title: "Sign in" }}
        route={{ name: "(auth)/login" }}
        back={{ title: "Welcome", href: undefined }}
      />,
    );

    expect(headerProps).toHaveLength(1);
    expect(headerProps[0]?.headerStatusBarHeight).toBe(mockInsets.top);
    expect(headerProps[0]?.title).toBe("Sign in");
  });

  it("gives the actions their full measured width before fitting the heading", async () => {
    await render(<PushedStackHeader options={{ title: "Personal information" }} route={{ name: "details" }} />);
    expect(screen.getByText("Personal information").props.minimumFontScale).toBe(0.8);
    expect(StyleSheet.flatten(headerProps[0].headerRightContainerStyle)).toMatchObject({
      flexGrow: 0, flexShrink: 0, flexBasis: "auto",
    });
    expect(StyleSheet.flatten(headerProps[0].headerTitleContainerStyle)).toMatchObject({
      flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0,
    });
  });

  it.each(["Sign in", "New request"])("keeps the theme gear in the %s header", async (title) => {
    jest.replaceProperty(Platform, "OS", "android");
    try {
      await render(
        <PushedStackHeader options={pushedScreenOptions(title)} route={{ name: "test" }} />,
      );

      expect(screen.getByRole("button", { name: "Choose theme" })).toBeOnTheScreen();
      expect(headerProps[0]?.title).toBe(title);
      expect(headerProps[0]?.headerStatusBarHeight).toBe(mockInsets.top);
    } finally {
      jest.restoreAllMocks();
    }
  });

  it("carries the notification bell, with its count, once signed in (#230)", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    useSession.setState({ user: { id: "user_client" } as never });
    clearLegalGate("user_client");
    useNotifications.setState({
      items: [
        {
          id: "n1",
          userId: "user_client",
          orderId: "ord_1",
          title: "Ready",
          body: "",
          read: false,
          at: "2026-10-15T00:00:00Z",
        },
      ],
      readIds: [],
    });
    try {
      await render(
        <PushedStackHeader options={pushedScreenOptions("Order")} route={{ name: "order/[id]" }} />,
      );

      expect(screen.getByRole("button", { name: "Alerts, 1 unread" })).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: "Choose theme" })).toBeOnTheScreen();
    } finally {
      useSession.setState({ user: null });
      jest.restoreAllMocks();
    }
  });
});
