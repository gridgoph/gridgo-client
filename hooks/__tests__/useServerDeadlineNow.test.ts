import { act, renderHook } from "@testing-library/react-native";

import { useServerDeadlineNow } from "@/hooks/useServerDeadlineNow";
import { resetServerClock } from "@/lib/serverClock";

beforeEach(() => {
  jest.useFakeTimers();
  resetServerClock(0, false);
});

afterEach(() => {
  jest.useRealTimers();
  resetServerClock(0, false);
});

it("uses the fallback until an HTTP clock is known and crosses a changed deadline without a minute tick", async () => {
  const now = Date.now();
  const deadline = new Date(now + 1000).toISOString();
  const { result, rerender } = await renderHook((ms: number) => useServerDeadlineNow(deadline, ms), { initialProps: 50 });
  expect(result.current).toBe(now + 50);
  resetServerClock(500);
  await rerender(51);
  expect(result.current).toBe(now + 500);
  await act(() => jest.advanceTimersByTime(600));
  expect(result.current).toBeGreaterThanOrEqual(Date.parse(deadline));
});

it("re-arms a 30-day award without overflowing the native timer", async () => {
  const month = 30 * 86400000;
  const expires = Date.now() + month;
  const { result } = await renderHook(() => useServerDeadlineNow(new Date(expires).toISOString()));
  await act(() => jest.advanceTimersByTime(month - 1));
  expect(result.current).toBeLessThan(expires);
  await act(() => jest.advanceTimersByTime(100));
  expect(result.current).toBeGreaterThanOrEqual(expires);
});
