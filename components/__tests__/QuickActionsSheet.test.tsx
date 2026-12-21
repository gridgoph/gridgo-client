import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { Platform, StyleSheet } from "react-native";

import { tabBarPaintedHeight } from "@/components/GridgoTabBar";
import { useQuickActions } from "@/store/quickActions";
import { renderQuickActions, setUpQuickActions } from "@/test/quickActionsHarness";

/** The "+" sheet (client#335): what it offers, before anything is pressed. */

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
  router: { push: mockPush, replace: jest.fn(), back: jest.fn() },
}));
jest.mock("@/lib/api", () => jest.requireActual("@/test/quickActionsApiMock").quickActionsApiMock());

it("draws nothing while closed", async () => {
  setUpQuickActions();
  useQuickActions.setState({ open: false });
  await renderQuickActions();

  expect(screen.queryByTestId("quick-actions-sheet")).toBeNull();
});

it("offers every action, keeping unusable ones with their reason", async () => {
  setUpQuickActions({ unread: 2 });
  await renderQuickActions();

  expect(await screen.findByRole("header", { name: "Quick actions" })).toBeTruthy();
  expect(screen.getByLabelText(/^Start a new print/)).toBeTruthy();
  expect(screen.getByText("Chat with GRIDGO")).toBeTruthy();
  expect(screen.getByText("2 new")).toBeTruthy();
  expect(screen.getByText("Get a quote")).toBeTruthy();
  expect(screen.getByText("Report a problem")).toBeTruthy();
  expect(await screen.findByText("No order in progress")).toBeTruthy();
  expect(screen.getByText("No past print yet")).toBeTruthy();
  expect(screen.getByText("Founding User mission")).toBeTruthy();
  expect(screen.getByText("2 / 5")).toBeTruthy();
});

it("leaves the mission row out for a client who is not a tester", async () => {
  setUpQuickActions({ tester: false });
  await renderQuickActions();

  expect(await screen.findByRole("header", { name: "Quick actions" })).toBeTruthy();
  expect(screen.queryByText("Founding User mission")).toBeNull();
});

it("keeps the folded close button and all four destinations available while the sheet scrolls", async () => {
  setUpQuickActions();
  const navigate = jest.fn();
  await renderQuickActions(navigate);

  const bar = within(screen.getByTestId("gridgo-tab-bar"));
  const close = bar.getByRole("button", { name: "Close quick actions" });
  expect(StyleSheet.flatten(close.props.style)).toMatchObject({ width: 64, height: 64 });
  expect(bar.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual(["Home", "Orders", "Alerts", "Account"]);
  expect(bar.getByRole("tab", { name: "Home" }).props.accessibilityState.selected).toBe(true);
  await fireEvent.press(bar.getByRole("tab", { name: "Orders" }));
  expect(navigate).toHaveBeenCalledWith("orders");
  await waitFor(() => expect(screen.queryByTestId("quick-actions-sheet")).toBeNull());
});

it("gives each action a full row and keeps the complete support label beside its badge", async () => {
  setUpQuickActions({ unread: 14 });
  await renderQuickActions();
  const list = within(screen.getByTestId("quick-actions-list"));
  const rows = list.getAllByRole("button");
  expect(rows.map((row) => row.props.testID)).toEqual([
    "quick-action-start", "quick-action-track", "quick-action-reorder", "quick-action-quote",
    "quick-action-chat", "quick-action-report", "quick-action-missions",
  ]);
  for (const row of rows) {
    const style = StyleSheet.flatten(row.props.style);
    expect(style.width).toBeUndefined();
    expect(style.minHeight).toBeGreaterThanOrEqual(48);
  }
  expect(list.getByText("Chat with GRIDGO").props.numberOfLines).toBeUndefined();
  expect(list.getByLabelText(/Chat with GRIDGO. 9\+ new/)).toBeTruthy();
  expect(list.getByLabelText(/Founding User mission. 2 \/ 5/)).toBeTruthy();
});

it("keeps the same bar, safe area and centre target under the overlay through both transitions", async () => {
  setUpQuickActions();
  useQuickActions.setState({ open: false });
  await renderQuickActions();

  const bar = screen.getByTestId("gridgo-tab-bar");
  const centre = screen.getByTestId("quick-actions-open");
  const geometry = StyleSheet.flatten(bar.props.style);
  await fireEvent.press(centre);
  const overlay = await screen.findByTestId("quick-actions-overlay");
  expect(StyleSheet.flatten(overlay.props.style).bottom).toBe(tabBarPaintedHeight(Platform.OS, 34));
  expect(screen.getByTestId("gridgo-tab-bar")).toBe(bar);
  expect(StyleSheet.flatten(bar.props.style)).toEqual(geometry);
  expect(screen.getByTestId("quick-actions-close")).toBe(centre);
  expect(screen.getAllByRole("tab")).toHaveLength(4);

  await fireEvent.press(centre);
  await waitFor(() => expect(screen.queryByTestId("quick-actions-overlay")).toBeNull());
  expect(screen.getByTestId("gridgo-tab-bar")).toBe(bar);
  expect(screen.getByTestId("quick-actions-open")).toBe(centre);
  expect(StyleSheet.flatten(bar.props.style)).toEqual(geometry);
});
