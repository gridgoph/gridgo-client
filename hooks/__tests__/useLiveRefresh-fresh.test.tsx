import { act, renderHook } from "@testing-library/react-native";
import { AppState } from "react-native";

import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { invalidate, noteChangeSent } from "@/lib/live";

/**
 * A screen that opts in (`freshForMs`) comes back into focus without reading
 * again when its last full refresh is seconds old and nothing could have
 * changed what it shows. Home is the one that opts in: the reviewer counted 9
 * requests on every return to Home, including a return a moment after leaving.
 * Each test here counts refreshes; one refresh of Home is those requests.
 */

let mockFocused = true;
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual("react");
    const focused = mockFocused;
    useEffect(() => (focused ? effect() : undefined), [effect, focused]);
  },
}));

type Hook = Awaited<ReturnType<typeof renderHook>>;
const FRESH_MS = 10_000;

async function open(refresh: () => unknown, freshForMs = FRESH_MS): Promise<Hook> {
  mockFocused = true;
  const hook = await renderHook(() =>
    useLiveRefresh(["orders", "catalog"], refresh as () => void, { focusDelayMs: 0, freshForMs }),
  );
  await act(() => jest.advanceTimersByTimeAsync(1));
  return hook;
}

/** Cover the screen, let `away` happen, and come back. */
async function leaveAndReturn(hook: Hook, away: () => void | Promise<void> = () => undefined) {
  mockFocused = false;
  await hook.rerender({});
  await away();
  mockFocused = true;
  await hook.rerender({});
  await act(() => jest.advanceTimersByTimeAsync(100));
}

beforeEach(() => {
  jest.useFakeTimers();
  Object.defineProperty(AppState, "currentState", { configurable: true, value: "active" });
});

afterEach(() => {
  jest.useRealTimers();
});

it("does not read again on a return within the window when nothing happened", async () => {
  const refresh = jest.fn();
  const hook = await open(refresh);
  expect(refresh).toHaveBeenCalledTimes(1);
  await leaveAndReturn(hook, () => act(() => jest.advanceTimersByTimeAsync(3_000)));
  await leaveAndReturn(hook, () => act(() => jest.advanceTimersByTimeAsync(3_000)));
  // Before: 3 refreshes for these three focuses. Now: 1.
  expect(refresh).toHaveBeenCalledTimes(1);
  await hook.unmount();
});

it("reads again once the last refresh is older than the window", async () => {
  const refresh = jest.fn();
  const hook = await open(refresh);
  await leaveAndReturn(hook, () => act(() => jest.advanceTimersByTimeAsync(FRESH_MS + 1)));
  expect(refresh).toHaveBeenCalledTimes(2);
  await hook.unmount();
});

it("reads again when a hint for what it shows arrived while it was covered", async () => {
  const refresh = jest.fn();
  const hook = await open(refresh);
  // Not one of this screen's resources: nothing it shows has changed.
  await leaveAndReturn(hook, () => invalidate("carts"));
  expect(refresh).toHaveBeenCalledTimes(1);
  await leaveAndReturn(hook, () => invalidate("orders"));
  expect(refresh).toHaveBeenCalledTimes(2);
  // The stream coming back says everything may have changed.
  await leaveAndReturn(hook, () => invalidate());
  expect(refresh).toHaveBeenCalledTimes(3);
  await hook.unmount();
});

it("reads again after this phone sent GRIDGO a change", async () => {
  const refresh = jest.fn();
  const hook = await open(refresh);
  await leaveAndReturn(hook, () => noteChangeSent());
  expect(refresh).toHaveBeenCalledTimes(2);
  await hook.unmount();
});

it("reads again when a read of the last refresh failed", async () => {
  const refresh = jest.fn(async () => false);
  const hook = await open(refresh);
  await leaveAndReturn(hook);
  expect(refresh).toHaveBeenCalledTimes(2);
  await hook.unmount();
});

it("reads again when the screen was covered before the refresh finished", async () => {
  let finish: () => void = () => undefined;
  const refresh = jest.fn(() => new Promise<void>((done) => (finish = done)));
  const hook = await open(refresh);
  await leaveAndReturn(hook, async () => {
    finish();
    await act(() => jest.advanceTimersByTimeAsync(1));
  });
  expect(refresh).toHaveBeenCalledTimes(2);
  await hook.unmount();
});

it("still refreshes at once on a live hint while in focus", async () => {
  const refresh = jest.fn();
  const hook = await open(refresh);
  await act(async () => {
    invalidate("orders");
    await jest.advanceTimersByTimeAsync(100);
  });
  expect(refresh).toHaveBeenCalledTimes(2);
  await hook.unmount();
});

it("reads on every focus when a screen does not opt in", async () => {
  const refresh = jest.fn();
  const hook = await open(refresh, 0);
  await leaveAndReturn(hook);
  await leaveAndReturn(hook);
  expect(refresh).toHaveBeenCalledTimes(3);
  await hook.unmount();
});
