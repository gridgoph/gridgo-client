import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { useServerDeadlineNow } from "@/hooks/useServerDeadlineNow";
import { effectiveOffsetMs } from "@/lib/serverClock";
import { useVouchers } from "@/store/vouchers";

/** Open surveys and their rewards follow the same offset as the wallet, including on resume. */
export function useVoucherDeadline(deadline: string | null | undefined): number {
  const fallback = useVouchers((state) => state.offsetMs);
  return useServerDeadlineNow(deadline, fallback);
}

/** The phone's clock, read lazily by React (initial state and the tick change). */
const readPhoneClock = () => Date.now();

/**
 * GRIDGO's time now, redrawn every `tickMs`. The wallet's countdowns run on
 * this so a phone with a wrong clock still counts down to GRIDGO's expiry.
 */
export function useServerNow(tickMs: number): number {
  const offsetMs = useVouchers((state) => state.offsetMs);
  const [phoneNow, setPhoneNow] = useState(readPhoneClock);
  // A caller that idles on a slow tick and then needs seconds (Home's payment to
  // resume) must not draw its first frame from the time saved while idle: read
  // the clock again as the tick changes, before that frame commits (review of #555).
  const [tickedAt, setTickedAt] = useState(tickMs);
  if (tickedAt !== tickMs) {
    setTickedAt(tickMs);
    setPhoneNow(readPhoneClock);
  }
  useEffect(() => {
    const timer = setInterval(() => setPhoneNow(Date.now()), tickMs);
    return () => clearInterval(timer);
  }, [tickMs]);
  // The newest API Date header wins; the wallet's one-off server time only while none was read.
  return phoneNow + effectiveOffsetMs(offsetMs);
}

/**
 * Reads the wallet again when the app comes back to the foreground: a held
 * voucher may have been released, or one may have expired, while it was away.
 */
export function useWalletOnResume(read: () => void): void {
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") read();
    });
    return () => subscription.remove();
  }, [read]);
}
