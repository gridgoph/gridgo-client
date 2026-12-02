import { appInstallChannel } from "@/lib/buildDistribution";
import { openReleaseDestination, releaseNoticeDestination } from "@/lib/releasePush";
import { accountHold } from "@/lib/accountHold";
import { getExpressGroup, getOrder, getQuoteRequest, getSupportChatThread, markNotificationRead } from "@/lib/api";
import { isQuoteNotification, quoteNotificationRoute } from "@/lib/quoteRequests";
import {
  useRouter,
  useRootNavigationState,
  useSegments,
  type Href,
} from "expo-router";
import { useEffect, useLayoutEffect, useRef } from "react";
import { AppState, Linking } from "react-native";

import {
  groupNotificationRoute,
  isGroupNotification,
  parsePushData,
  PUSH_FOREGROUND_BEHAVIOR,
  pushTapKey,
  pushTargetRoute,
  SEASON_PUSH_TYPE,
  SUPPORT_MESSAGE_PUSH_TYPE,
  supportThreadRoute,
  type PushData,
} from "@/lib/push";
import { hasActiveSession } from "@/lib/sessionGuard";
import { CALL_INCOMING_TYPE, callPushOrder } from "@/lib/orderCalls";
import { useCall } from "@/store/call";
import { useNotifications } from "@/store/notifications";
import { useSeasonWindows } from "@/store/seasonWindows";
import { getNotificationsNative, pushSupported, subscribePushTokenRotation, usePush } from "@/store/push";
import { cancelLegacyTesterReminders } from "@/store/testerProgram";
import { useSession } from "@/store/session";

/**
 * Push, wired to the app: registration, token rotation, and opening the right
 * screen when someone taps a notification.
 *
 * Mounted once, from the root layout. Everything it decides comes from
 * `lib/push.ts`; everything it stores goes through `store/push.ts`. The
 * supplier and rider apps must adapt the protected-route readiness check and
 * authorized destination read as well as `pushTargetRoute`.
 *
 * Do not statically import `expo-notifications`. Expo Go Android SDK 53 throws
 * at import time; `getNotificationsNative` skips that runtime or swallows a
 * failed load so a throw costs push, never the app.
 */

/**
 * The screen a tap may actually open, read with this person's own session.
 *
 * - An Operations message names no thread in its push, so the tap marks the
 *   notice read — `PATCH /notifications/:id` answers with its `threadId` — and
 *   opens that thread once `GET /support-chat/threads/:id` lets this person
 *   read it. A notice that is gone, or a thread that is not theirs or no
 *   longer there, opens the chat history instead of a guess at the newest.
 * - Anything about an order (the order, its receipt, its delivery chat) opens
 *   only once the order reads back; otherwise the notification list, which can
 *   explain itself. The delivery chat says for itself when it has closed.
 */
async function resolvePushDestination(data: PushData, target: string): Promise<string> {
  if (data.type === SUPPORT_MESSAGE_PUSH_TYPE) {
    if (!data.notificationId) return target;
    try {
      const { threadId } = await markNotificationRead(data.notificationId);
      const thread = supportThreadRoute(threadId);
      if (!thread || !threadId) return target;
      await getSupportChatThread(threadId);
      return thread;
    } catch {
      return target;
    }
  }
  // A quote notice names its quote only on the inbox row; marking the notice
  // read reads it back, and the quote opens once it reads as this client's.
  if (isQuoteNotification(data.type)) {
    if (!data.notificationId) return target;
    try {
      const notification = await markNotificationRead(data.notificationId);
      if (!notification.quoteRequestId) return target;
      await getQuoteRequest(notification.quoteRequestId);
      return quoteNotificationRoute(notification) ?? target;
    } catch {
      return target;
    }
  }
  if (isGroupNotification(data.type)) {
    if (!data.notificationId) return target;
    try {
      const notification = await markNotificationRead(data.notificationId);
      const route = groupNotificationRoute(notification);
      if (!route || !notification.groupId) return target;
      // A removed member can no longer read the group; the inbox explains it.
      await getExpressGroup(notification.groupId);
      return route;
    } catch {
      return target;
    }
  }
  if (target.startsWith("/order/") && data.orderId) {
    try {
      await getOrder(data.orderId);
    } catch {
      return "/(tabs)/notifications";
    }
  }
  return target;
}

export function usePushNotifications(): void {
  const router = useRouter();
  const navigation = useRootNavigationState();
  const segments = useSegments();
  const protectedReady = Boolean(
    navigation?.key &&
    segments[0] &&
    segments[0] !== "(auth)" &&
    segments[0] !== "sso-callback",
  );
  const readyRef = useRef(protectedReady);
  useLayoutEffect(() => {
    readyRef.current = protectedReady;
  }, [protectedReady]);
  const user = useSession((s) => s.user);
  const signedIn = hasActiveSession(user);
  const held = accountHold(user) != null;

  /**
   * A tap that arrived before there was anywhere to send it.
   *
   * The GRIDGO projection lives in memory, so a cold-start target waits while
   * Clerk restores or the person signs in. Routing before that projection is
   * ready would bounce off the route guard.
   *
   * Wait for an authenticated destination to mount, then route on the next
   * animation frame. Authentication alone does not mean Stack.Protected has
   * committed its destination tree. Native cold-start delivery still needs a
   * device check after builds.
   */
  const tapSequence = useRef(0);
  const pending = useRef<{data: PushData; target: string; ownerId: string | null; sequence: number} | null>(null);
  useEffect(() => {
    const unsubscribe = useSession.subscribe((state, previous) => {
      if (previous.user?.id && previous.user.id !== state.user?.id) {
        tapSequence.current++;
        pending.current = null;
      }
    });
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- Invalidate the latest tap on cleanup; this ref is a sequence counter, not a node.
      tapSequence.current++;
      unsubscribe();
    };
  }, []);
  /** Taps already routed (`pushTapKey`), so a tap opens its screen once. */
  const routed = useRef(new Set<string>());

  useEffect(() => {
    // Older builds scheduled "Day N of 14" tester reminders weeks ahead; they
    // live in the OS and would keep firing after the update. Once per launch.
    void cancelLegacyTesterReminders();
  }, []);

  useEffect(() => {
    // Register on **every launch**, signed in or not, and again whenever the
    // account changes. The contract calls this idempotent and cheap and asks
    // apps to do exactly that — a token Firebase has quietly reissued is the
    // common way push stops arriving with nothing visibly wrong.
    //
    // Not gated on a session: a phone with permission granted and nobody
    // signed in registers unclaimed, which is what lets GRIDGO tell a customer
    // that installed the app and stopped there to update it. Signing in
    // re-runs this with a bearer and claims the same token — see `store/push.ts`.
    if (held) return;
    void usePush.getState().registerIfGranted();
  }, [signedIn, user?.id, held]);

  useEffect(() => {
    // Back in the foreground: the permission may have changed behind the app's
    // back — most often because a blocked card sent the person to the phone's
    // settings — and a granted phone registers again, which also catches a
    // token Firebase reissued while the app sat in the background.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void usePush.getState().resume();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    // Web has no FCM surface in this MVP; Expo Go throws on the import. A
    // throw from any of these calls must cost push, never the screen.
    if (!pushSupported()) return;
    let Notifications: ReturnType<typeof getNotificationsNative>;
    try {
      Notifications = getNotificationsNative();
    } catch {
      return;
    }
    if (!Notifications) return;

    const route = (identifier: string, data: unknown, title?: string | null) => {
      const parsed = parsePushData(data);
      const key = pushTapKey(identifier, parsed);
      if (routed.current.has(key)) return;
      routed.current.add(key);
      const sequence = ++tapSequence.current;
      const release = releaseNoticeDestination(data, title, appInstallChannel());
      if (release) {
        pending.current = null;
        // An update is public and can rescue a signed-out install too. A store
        // install opens its store, never the APK download.
        void openReleaseDestination(release, (url) => Linking.openURL(url));
        void Notifications?.clearLastNotificationResponseAsync?.().catch(() => undefined);
        return;
      }
      pending.current = null;
      const target = pushTargetRoute(parsed);
      // Public and not tied to an account, so it need not wait for a session.
      if (parsed.type === SEASON_PUSH_TYPE) void useSeasonWindows.getState().reveal();
      // An incoming call opens over its order, ringing only if it still is.
      // A cold start rings from the order screen's own read once it mounts.
      if (parsed.type === CALL_INCOMING_TYPE && parsed.orderId && hasActiveSession(useSession.getState().user)) {
        useCall.getState().checkOrder(parsed.orderId);
      }
      if (!hasActiveSession(useSession.getState().user) || !readyRef.current) {
        pending.current = {data: parsed, target, ownerId: useSession.getState().user?.id ?? null, sequence};
        return;
      }
      // The push carries no order state by design, so the screen fetches the
      // order itself. Re-read the list too, once the tap is resolved: the record
      // behind this push is already in it, a support tap has just marked it
      // read, and its unread badge should not survive the tap.
      // `pushTargetRoute` returns a route this app declares; typed routes
      // cannot see that through a string it built at runtime.
      const ownerId = useSession.getState().user?.id;
      void (async () => {
        const destination = await resolvePushDestination(parsed, target);
        void useNotifications.getState().refresh();
        if (sequence === tapSequence.current && ownerId && ownerId === useSession.getState().user?.id && readyRef.current) router.push(destination as Href);
      })();
    };

    try {
      /**
       * What a push does while the app is open and in front of the person.
       *
       * Nothing visible — see `PUSH_FOREGROUND_BEHAVIOR`. Installed as soon as
       * the native module is known to exist, before the listeners below. It
       * runs only in the foreground, so a closed or backgrounded app is
       * untouched and Android draws the server's own title and body.
       */
      Notifications.setNotificationHandler({
        handleNotification: async () => ({ ...PUSH_FOREGROUND_BEHAVIOR }),
      });

      // A tap while the app is running or backgrounded.
      const launchSequence = tapSequence.current;
      const tap = Notifications.addNotificationResponseReceivedListener(
        (response) => {
          route(
            response.notification.request.identifier,
            response.notification.request.content.data,
            response.notification.request.content.title,
          );
        },
      );

      // A tap that launched the app. The listener above does not replay it.
      void Notifications.getLastNotificationResponseAsync()
        .then((response) => {
          if (!response || launchSequence !== tapSequence.current) return;
          route(
            response.notification.request.identifier,
            response.notification.request.content.data,
            response.notification.request.content.title,
          );
        })
        .catch(() => {
          // Expo Go / web: the method is missing. Push stays off.
        });

      // A push landing in the foreground shows nothing (see the handler above);
      // its whole effect is that the in-app list and its badge catch up — and
      // an incoming call rings, in case the live stream missed its pointer.
      const received = Notifications.addNotificationReceivedListener((notification) => {
        void useNotifications.getState().refresh();
        const incoming = callPushOrder(notification.request.content.data);
        if (incoming && hasActiveSession(useSession.getState().user)) useCall.getState().checkOrder(incoming);
      });

      // Firebase can reissue a token while the app is running. A stale one stops
      // delivering silently, which is the failure nobody reports.
      const unsubscribeRotation = subscribePushTokenRotation((token) => {
        void usePush.getState().adoptToken(token);
      });

      return () => {
        tap.remove();
        received.remove();
        unsubscribeRotation();
      };
    } catch {
      return;
    }
  }, [router]);

  useEffect(() => {
    if (!signedIn || !protectedReady || !pending.current) return;
    const entry = pending.current;
    const ownerId = user?.id;
    if (entry.ownerId && entry.ownerId !== ownerId) {pending.current=null;return;}
    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      void (async () => {
        const destination = await resolvePushDestination(entry.data, entry.target);
        if (cancelled || entry.sequence !== tapSequence.current || ownerId !== useSession.getState().user?.id || !readyRef.current || pending.current !== entry) return;
        router.push(destination as Href);
        pending.current = null;
        void useNotifications.getState().refresh();
        void getNotificationsNative()?.clearLastNotificationResponseAsync?.().catch(() => undefined);
      })();
    });
    return () => {cancelled=true;cancelAnimationFrame(frame);};
  }, [signedIn, protectedReady, router, user?.id]);
}
