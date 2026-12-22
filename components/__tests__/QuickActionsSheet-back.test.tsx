import { act, screen, waitFor } from "@testing-library/react-native";

import { BackHandler } from "react-native";

import { useQuickActions } from "@/store/quickActions";
import { renderQuickActions, setUpQuickActions } from "@/test/quickActionsHarness";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
  router: { push: mockPush, replace: jest.fn(), back: jest.fn() },
}));
jest.mock("@/lib/api", () => jest.requireActual("@/test/quickActionsApiMock").quickActionsApiMock());

it("closes on Android Back", async () => {
  const remove = jest.fn();
  const listen = jest.spyOn(BackHandler, "addEventListener").mockImplementation(() => ({ remove }));
  setUpQuickActions();
  await renderQuickActions();
  expect(await screen.findByTestId("quick-actions-sheet")).toBeTruthy();

  const call = listen.mock.calls.find(([event]) => event === "hardwareBackPress");
  expect(call).toBeDefined();
  await act(async () => {
    expect(call![1]({ type: "hardwareBackPress", timeStamp: Date.now() })).toBe(true);
  });

  await waitFor(() => expect(useQuickActions.getState().open).toBe(false));
  await waitFor(() => expect(screen.queryByTestId("quick-actions-sheet")).toBeNull());
});
