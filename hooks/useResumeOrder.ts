import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef, type RefObject } from "react";

import { oneOrderOn } from "@/lib/oneOrder";
import { linkIsHeld } from "@/store/heldLink";
import { placeFor, useOrderResume } from "@/store/orderResume";
import { usePlatformSettings } from "@/store/platformSettings";

/**
 * Takes a client back to the order they were on when the app closed, or to the
 * request a link opened the app with (gridgo-client#661).
 *
 * Every launch lands on Home while the session restores. This waits there for
 * GRIDGO's current settings, because a stored switch is never trusted, and
 * opens the order on top so back returns Home. Someone who has already moved
 * on is left where they are. The mission popup opens by itself over Home, so
 * the order waits for it to close. A link that opened another page
 * (`linkOpened`) is what they asked for, so the saved order stays closed.
 */
export function useResumeOrder(userId: string | null, linkOpened?: RefObject<boolean>): void {
  const router = useRouter();
  const path = usePathname();
  /** Who this launch has already been decided for. */
  const decided = useRef<string | null>(null);
  const on = usePlatformSettings((s) => oneOrderOn(s.settings));
  const hydrated = useOrderResume((s) => s.hydrated);
  const link = useOrderResume((s) => s.link);

  useEffect(() => {
    if (!userId) decided.current = null;
    if (!userId || !on || !hydrated || path === "/mission") return;
    if (decided.current === userId && !link) return;
    const frame = requestAnimationFrame(() => {
      decided.current = userId;
      if (useOrderResume.getState().screen || path !== "/home") return;
      const request = useOrderResume.getState().takeLink();
      // Two callbacks of one frame run in either order on a phone, so the link may not have opened yet.
      if (!request && (linkOpened?.current || linkIsHeld())) return;
      const place = placeFor(userId);
      if (request) {
        router.push({ pathname: "/services", params: request });
      } else if (place && "draft" in place) {
        router.push({ pathname: "/services", params: { category: place.draft.category, resume: "1" } });
      } else if (place?.big) {
        router.push({ pathname: "/services", params: { category: place.category ?? "", requestId: place.request } });
      } else if (place) {
        router.push({ pathname: "/services", params: { one: "1", requestId: place.request } });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [userId, on, hydrated, link, path, router, linkOpened]);
}
