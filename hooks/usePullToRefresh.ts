import { useCallback, useRef, useState } from "react";

import { useThemeColors } from "@/hooks/useTheme";

/**
 * Pull down to refresh, for a list's scroll view:
 * `refreshControl={<RefreshControl {...usePullToRefresh(read)} />}`.
 *
 * `read` is the read the list already does on focus, nothing new. It must
 * share a request that is already out rather than send a second one; a
 * second pull while the first is still reading does nothing.
 *
 * A routine control, so it is drawn in ink on the surface, never in yellow
 * (ENGINEERING.md, the yellow rule): `tintColor` is the iPhone spinner,
 * `colors` and `progressBackgroundColor` the Android one, both from the
 * theme in use.
 */
export function usePullToRefresh(read: () => unknown) {
  const token = useThemeColors();
  const [refreshing, setRefreshing] = useState(false);
  const reading = useRef(false);
  const onRefresh = useCallback(() => {
    if (reading.current) return;
    reading.current = true;
    setRefreshing(true);
    void Promise.resolve()
      .then(read)
      .catch(() => undefined)
      .finally(() => {
        reading.current = false;
        setRefreshing(false);
      });
  }, [read]);
  return {
    refreshing,
    onRefresh,
    tintColor: token.textPrimary,
    colors: [token.textPrimary],
    progressBackgroundColor: token.surface,
  };
}
