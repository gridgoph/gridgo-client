import { accountHold } from "@/lib/accountHold";
import { clearProductCategoryCache } from "@/lib/api";
import { clearBoardCache } from "@/lib/shopBoards";
import { clearListingCache } from "@/lib/listingCache";
import { useEffect } from "react";
import { AppState } from "react-native";
import { openAlertStream, type AlertStreamHandle } from "@/lib/alertStream";
import { invalidate } from "@/lib/live";
import { useCall } from "@/store/call";
import { useNotifications } from "@/store/notifications";
import { useSession } from "@/store/session";

/** One stream for the authenticated app, independently of push permission. */
export function useLiveNotifications(): void {
  const owner = useSession((s) => s.user?.id ?? null);
  const held = useSession((s) => accountHold(s.user) != null);
  useEffect(() => {
    if (!owner || held) return;
    let active = true;
    let stream: AlertStreamHandle | null = null;
    let cursor: string | null = null;
    let inboxTimer: ReturnType<typeof setTimeout> | null = null;
    let connected = false;
    const current = () => active && useSession.getState().user?.id === owner;
    // `opening`: the app has just come to the front. A screen opening at the
    // same moment may already be reading the inbox, and that answer serves
    // both. Every other read here answers a notice or a hint, so it is its own.
    let joinNext = false;
    const inbox = (opening = false) => {
      if (!current()) return;
      if (inboxTimer) {
        if (!opening) joinNext = false;
        return;
      }
      joinNext = opening;
      inboxTimer = setTimeout(() => {
        inboxTimer = null;
        const joinPending = joinNext;
        joinNext = false;
        if (current()) void useNotifications.getState().refresh({ joinPending });
      }, 80);
    };
    const reconcile = (opening = false) => {
      if (current()) {
        clearBoardCache();
        clearListingCache();
        clearProductCategoryCache();
        void useSession.getState().refresh();
        inbox(opening);
        invalidate();
        // A ring that was announced while the stream was down is found here.
        void useCall.getState().sweepIncoming();
      }
    };
    const start = () => {
      if (!current() || stream) return;
      reconcile(true);
      stream = openAlertStream({
        getResumeFrom: () => cursor,
        onNotification: (notification) => {
          if (!current()) return;
          cursor = notification.id;
          inbox();
        },
        onInvalidate: (event) => {
          if (!current()) return;
          if (
            ["catalog", "services", "availability", "settings"].includes(
              event.resource,
            )
          ) {
            clearBoardCache();
            clearListingCache();
            clearProductCategoryCache();
          }
          if (event.resource === "notifications") inbox();
          if (event.resource === "calls" && event.id) useCall.getState().checkOrder(event.id);
          if (event.resource === "identity" || event.resource === "approvals")
            void useSession.getState().refresh();
          invalidate(event.resource);
        },
        onStatus: (live) => {
          if (!current()) return;
          connected = live;
          if (live) reconcile();
        },
        onResumeUnavailable: () => {
          cursor = null;
          reconcile();
        },
      });
    };
    if (AppState.currentState === "active" || AppState.currentState == null)
      start();
    const lifecycle = AppState.addEventListener("change", (state) => {
      if (state === "active") start();
      else {
        stream?.close();
        stream = null;
        connected = false;
        // What arrives from here on reaches the phone as a push, with its own
        // sound. The read on the way back sets a new baseline instead of
        // ringing the bell for it a second time (#230).
        useNotifications.getState().rebaseline();
      }
    });
    const fallback = setInterval(() => {
      if (!connected && AppState.currentState === "active") reconcile();
    }, 30_000);
    return () => {
      active = false;
      stream?.close();
      lifecycle.remove();
      clearInterval(fallback);
      if (inboxTimer) clearTimeout(inboxTimer);
    };
  }, [owner, held]);
}
