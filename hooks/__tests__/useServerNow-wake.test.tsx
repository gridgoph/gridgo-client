import { act, render } from "@testing-library/react-native";
import { useEffect } from "react";

import { useServerNow } from "@/hooks/useVoucherClock";
import { useVouchers } from "@/store/vouchers";

const committed: number[] = [];
function Host({ tickMs }: { tickMs: number }) {
  const now = useServerNow(tickMs);
  useEffect(() => {
    committed.push(now);
  });
  return null;
}

// Review of #555 (B5): Home idles on an hourly tick; when a payment to resume arrives, the
// first render must read the time now, not the time saved when Home went idle.
it("reads the time afresh the moment it starts ticking each second", async () => {
  jest.useFakeTimers({ now: Date.parse("2026-12-06T03:00:00Z") });
  useVouchers.setState({ offsetMs: 0 } as never);
  try {
    const view = await render(<Host tickMs={60 * 60 * 1000} />);
    await act(async () => {
      jest.setSystemTime(Date.parse("2026-12-06T03:02:00Z"));
    });
    committed.length = 0;
    await view.rerender(<Host tickMs={1000} />);
    expect(committed[0]).toBe(Date.parse("2026-12-06T03:02:00Z"));
  } finally {
    jest.useRealTimers();
  }
});
