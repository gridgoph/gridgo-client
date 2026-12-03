import { renderHook } from "@testing-library/react-native";

import { useServerNow } from "@/hooks/useVoucherClock";
import { acceptFirstStage } from "@/lib/acceptFirst";
import { noteServerDate, resetServerClock, serverClockKnown } from "@/lib/serverClock";
import { useVouchers } from "@/store/vouchers";

// Review of #519: the wallet's server time is read once; the API's Date header is read on every
// answer. A stale wallet offset (here −2 ms, from before the phone's clock moved) must never win
// over the newest header, or a phone six minutes fast closes a pay window GRIDGO still holds.

const SIX_MINUTES = 6 * 60_000;
const GRIDGO_NOW = Date.parse("2026-12-03T23:25:03.000Z");

/** One answer read while the phone's clock is `skew` off GRIDGO's: header at GRIDGO's second. */
function answerWithPhoneSkew(skew: number) {
  const sentAt = GRIDGO_NOW + skew - 100;
  noteServerDate(new Date(GRIDGO_NOW).toUTCString(), sentAt, sentAt + 200);
}

beforeEach(() => {
  resetServerClock(0, false);
  useVouchers.setState({ offsetMs: -2 });
});

afterEach(() => jest.restoreAllMocks());

it.each([
  ["six minutes fast", SIX_MINUTES],
  ["six minutes slow", -SIX_MINUTES],
])("a phone %s counts on the newest Date header, not the stale wallet offset", async (_label, skew) => {
  // The wallet was read before the clock moved; then an order read lands after it did.
  answerWithPhoneSkew(skew);
  jest.spyOn(Date, "now").mockReturnValue(GRIDGO_NOW + skew);
  const { result } = await renderHook(() => useServerNow(1000));
  expect(Math.abs(result.current - GRIDGO_NOW)).toBeLessThan(1_000);
  // The pay window agreed at 23:25:03 is open until 23:30:03, whichever way the phone is off.
  const order = {
    state: "awaiting_initial_payment",
    expressOrder: { acceptFlow: 2, status: "accepted", payBy: new Date(GRIDGO_NOW + 5 * 60_000).toISOString(), payment: { status: "not_submitted", options: { payBy: null } } },
  } as never;
  expect(acceptFirstStage(order, result.current)).not.toBe("pay_expired");
});

it("a header saying the phone is right (a zero offset) still beats the wallet's", async () => {
  useVouchers.setState({ offsetMs: 90_000 });
  answerWithPhoneSkew(0);
  expect(serverClockKnown()).toBe(true);
  jest.spyOn(Date, "now").mockReturnValue(GRIDGO_NOW);
  const { result } = await renderHook(() => useServerNow(1000));
  expect(Math.abs(result.current - GRIDGO_NOW)).toBeLessThan(1_000);
});

it("follows the phone's clock when it changes between answers", async () => {
  answerWithPhoneSkew(0);
  answerWithPhoneSkew(SIX_MINUTES);
  jest.spyOn(Date, "now").mockReturnValue(GRIDGO_NOW + SIX_MINUTES);
  const { result } = await renderHook(() => useServerNow(1000));
  expect(Math.abs(result.current - GRIDGO_NOW)).toBeLessThan(1_000);
});

it("uses the wallet's offset only while no header has been read", async () => {
  useVouchers.setState({ offsetMs: 90_000 });
  jest.spyOn(Date, "now").mockReturnValue(GRIDGO_NOW);
  const { result } = await renderHook(() => useServerNow(1000));
  expect(result.current).toBe(GRIDGO_NOW + 90_000);
});
