import { act, screen } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";

import OrderTrackerRoute from "@/app/order/tracker";
import * as api from "@/lib/api";
import { pinOrder, seedRequest } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ id: "order_1" }),
    useRouter: () => ({ push: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getOrder: jest.fn() }));

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("pauses tracker polling while backgrounded and resumes when active", async () => {
  jest.useFakeTimers();
  let listener: ((state: AppStateStatus) => void) | null = null;
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    listener = handler;
    return { remove: jest.fn() };
  });

  seedRequest();
  const getOrder = jest.mocked(api.getOrder);
  getOrder.mockReset();
  getOrder.mockResolvedValue(pinOrder());

  await renderScreen(<OrderTrackerRoute />);
  expect(await screen.findByText("READY BY ABOUT")).toBeTruthy();
  const afterMount = getOrder.mock.calls.length;

  // Polls while active.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(15_000);
  });
  expect(getOrder.mock.calls.length).toBe(afterMount + 1);

  // Stops polling when the app moves to the background.
  const beforeBg = getOrder.mock.calls.length;
  await act(async () => {
    listener?.("background");
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(60_000);
  });
  expect(getOrder.mock.calls.length).toBe(beforeBg);

  // Resumes polling once the app is active again.
  await act(async () => {
    listener?.("active");
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(15_000);
  });
  expect(getOrder.mock.calls.length).toBe(beforeBg + 1);
});
