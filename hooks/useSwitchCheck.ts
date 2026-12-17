import { useEffect, useRef } from "react";

import { useAppActive } from "@/hooks/useAppActive";
import { usePlatformSettings } from "@/store/platformSettings";

/** Reads the switches again when the client returns to an open order, which may have been paused meanwhile. */
export function useSwitchCheck(): void {
  const foreground = useAppActive();
  const was = useRef(foreground);
  useEffect(() => {
    const returned = foreground && !was.current;
    was.current = foreground;
    if (returned) void usePlatformSettings.getState().load({ refresh: true }).catch(() => undefined);
  }, [foreground]);
}
