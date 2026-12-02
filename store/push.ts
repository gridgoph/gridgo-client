import Constants from "expo-constants";
import { Linking, Platform } from "react-native";
import { create } from "zustand";

import * as api from "@/lib/api";
import { getFirebaseMessaging } from "@/lib/firebaseMessaging";
import { appInstallChannel } from "@/lib/buildDistribution";
import { liveGeneration, assertLiveGeneration } from "@/lib/live";
import { withRequestDeadline } from "@/lib/requestDeadline";
import { useSession } from "@/store/session";
import { userFacingError } from "@/lib/copy";
import {
  devicePlatform,
  isExpoGoRuntime,
  PUSH_CHANNEL,
  PUSH_CHANNEL_ID,
  pushChannelSilent,
  pushTokenProvider,
  readPushPermission,
  type PushPermission,
  type PushTokenProvider,
} from "@/lib/push";

let deviceMutation: Promise<unknown> = Promise.resolve();
export function serializeDeviceMutation<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const execute = () => withRequestDeadline(undefined, run);
  const pending = deviceMutation.then(execute, execute);
  deviceMutation = pending.catch(() => undefined);
  return pending;
}

type NotificationsNative = typeof import("expo-notifications");

let notificationsNative: NotificationsNative | null | undefined;

/**
 * The native module, or null when it must not be loaded.
 *
 * Expo Go Android SDK 53 throws at **import time**. Never statically import
 * `expo-notifications` from a module that loads at launch or on public auth.
 * Skip Expo Go entirely; if a require still throws, push is simply off.
 */
export function getNotificationsNative(): NotificationsNative | null {
  if (notificationsNative !== undefined) return notificationsNative;
  if (
    isExpoGoRuntime({
      appOwnership: Constants.appOwnership,
      executionEnvironment: Constants.executionEnvironment,
    })
  ) {
    notificationsNative = null;
    return null;
  }
  try {
    // Metro evaluates this only when called. A throw costs push, never the app.
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Must stay lazy: Expo Go can throw at import time.
    notificationsNative = require("expo-notifications") as NotificationsNative;
    return notificationsNative;
  } catch {
    notificationsNative = null;
    return null;
  }
}

/**
 * The one place `expo-notifications` is spoken to.
 *
 * Every rule this store applies lives in `lib/push.ts` and is unit-tested
 * without a native runtime; what is here is the plumbing that cannot be — the
 * channel, the permission dialog, the push token, and keeping the server's idea
 * of this phone in step with the phone's.
 *
 * Registration uses this client's API role context and session boundary.
 * Fleet reuse must adapt those as well as routes and permission-card placement.
 *
 * Three things that look like bugs and are not:
 *
 * - Registration happens only once permission is **granted**. A token from a
 *   phone that will not display a notification is a registration the server
 *   would send to and nothing would come of, and it would make sign-out's
 *   unregister asymmetric.
 * - Registration does **not** wait for a session. A customer that installs
 *   GRIDGO and never signs in is still a phone that has to hear "there is a new
 *   version, update your app", so a granted phone registers at launch with no
 *   bearer and the registration is *unclaimed*; signing in claims it. See
 *   `api.registerDeviceUnclaimed` — that route is provisional, so a deployment
 *   without it is a third outcome and not a failure anyone is shown.
 * - The native module is never statically imported. Expo Go Android SDK 53
 *   throws at **import time**, so a `try` around `getDevicePushTokenAsync`
 *   never runs if the file itself imported the module. `getNotificationsNative`
 *   skips Expo Go and treats a failed require as "push is off". A throw must
 *   cost push, never the app.
 */

/**
 * Where push can work at all.
 *
 * Web is deliberately out: the contract accepts a `web` platform, but browser
 * push needs a service worker and a VAPID key that this MVP does not ship, and
 * an enable card that leads nowhere is worse than no card. `lib/push.ts` keeps
 * the `web` value so a later build can turn this on without touching the
 * contract.
 */
export function pushSupported(os: string = Platform.OS): boolean {
  return os === "android" || os === "ios";
}

type PushState = {
  supported: boolean;
  permission: PushPermission;
  /** The FCM registration token this installation currently holds. */
  token: string | null;
  /**
   * Whether the last registration named the signed-in customer.
   *
   * False after an unclaimed launch registration, and again after sign-out. It
   * is what makes signing in re-register rather than trust a token that is on
   * the server under nobody's name.
   */
  claimed: boolean;
  /**
   * Android has silenced `gridgo_default` — set to Silent, sound None, or
   * blocked — so notifications land without a buzz. Re-read with permission.
   */
  channelSilent: boolean;
  /** A permission ask or a registration call is in flight. */
  busy: boolean;
  error: string | null;
  /** Read the OS's answer without asking for anything. */
  syncPermission: () => Promise<PushPermission>;
  /** Raise the system dialog, then register. Only ever called from a tap. */
  enable: () => Promise<boolean>;
  /** Launch, sign-in and token rotation all land here. No dialog is raised. */
  registerIfGranted: () => Promise<void>;
  /**
   * The app came back to the foreground: re-read the OS's answer and register
   * if it is now a yes. This is how a person who went to the phone's settings
   * from a blocked card comes back registered without tapping anything else.
   */
  resume: () => Promise<void>;
  /** Firebase reissued the token while the app was running. */
  adoptToken: (token: string) => Promise<void>;
  /**
   * Open the phone's settings for GRIDGO's channel, where a silenced channel
   * gets its sound back. The app's notification settings when Android will not
   * open the channel page, and the app's settings page after that.
   */
  openChannelSettings: () => Promise<void>;
  /**
   * Sign-out has already unregistered the token with the sign-out call. Forget
   * the claim, then put this phone back on the unclaimed list so GRIDGO can
   * still announce a new version to it.
   */
  release: () => Promise<void>;
};

/**
 * A deployment that has not opened unauthenticated registration yet.
 *
 * `401`/`403` is the answer today — `POST /devices` requires a bearer — and
 * `404`/`405` would be the answer if the route moves. None of them is something
 * a customer did, or can do anything about, so none reaches a screen: the phone
 * simply registers for real the moment somebody signs in.
 */
function isUnclaimedRouteAbsent(error: unknown): boolean {
  return (
    error instanceof api.ApiError &&
    (error.status === 401 || error.status === 403 || error.status === 404 || error.status === 405)
  );
}

/**
 * Create the channel the server's messages name.
 *
 * Android 8+ downgrades or drops a message whose `channel_id` it does not know,
 * and Android 13's permission dialog does not appear until at least one channel
 * exists — so this runs before the first permission read, not before the first
 * notification.
 */
async function ensureChannel(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  const Notifications = getNotificationsNative();
  if (!Notifications) return false;
  await Notifications.setNotificationChannelAsync(PUSH_CHANNEL_ID, {
    name: PUSH_CHANNEL.name,
    description: PUSH_CHANNEL.description,
    // Order deadlines, payment confirmations and a rider's messages: worth a
    // sound, a buzz and a heads-up banner, which is also what the server's
    // `priority: high` asks for. No `sound` key means Android's default sound.
    importance: Notifications.AndroidImportance.HIGH,
    enableVibrate: true,
    vibrationPattern: [...PUSH_CHANNEL.vibrationPattern],
  });
  // Android ignores all of that for a channel that already exists — the person
  // owns it from then on — so read back what the phone will actually do.
  try {
    return pushChannelSilent(await Notifications.getNotificationChannelAsync(PUSH_CHANNEL_ID));
  } catch {
    return false;
  }
}

/**
 * This installation's token and who issued it, or null.
 *
 * An iPhone build with Firebase asks Firebase for an FCM token, so the API's
 * FCM sender reaches it exactly as it reaches Android (`lib/firebaseMessaging.ios.ts`).
 * Everything else — Android, and an iPhone build without Firebase — keeps the
 * expo-notifications token: FCM on Android, the native APNs token on iOS.
 */
async function fetchToken(): Promise<{ token: string; provider: PushTokenProvider } | null> {
  const Notifications = getNotificationsNative();
  const firebase = getFirebaseMessaging();
  if (firebase) {
    // Firebase needs this launch's APNs token before it can issue an FCM one;
    // Expo's call waits for Apple's answer and reports Apple's own refusal.
    const token = await firebase.getToken(async () => {
      if (!Notifications) return null;
      const { data } = await Notifications.getDevicePushTokenAsync();
      return typeof data === "string" && data ? data : null;
    });
    return token ? { token, provider: "fcm" } : null;
  }
  if (!Notifications) return null;
  const { type, data } = await Notifications.getDevicePushTokenAsync();
  return typeof data === "string" && data ? { token: data, provider: pushTokenProvider(type) } : null;
}

/**
 * Hear about a token the issuer replaced while the app was running.
 *
 * Firebase's own refresh on an iPhone build with Firebase. Otherwise
 * expo-notifications' listener — and only there, because on such an iPhone
 * that listener reports the APNs token, which is not what the API was given.
 */
export function subscribePushTokenRotation(onToken: (token: string) => void): () => void {
  const adopt = (token: unknown) => {
    if (typeof token === "string" && token) onToken(token);
  };
  const firebase = getFirebaseMessaging();
  if (firebase) return firebase.onTokenRefresh(adopt);
  const Notifications = getNotificationsNative();
  if (!Notifications) return () => undefined;
  const subscription = Notifications.addPushTokenListener((token) => adopt(token.data));
  return () => subscription.remove();
}

export const usePush = create<PushState>((set, get) => ({
  supported: pushSupported(),
  permission: "unknown",
  token: null,
  claimed: false,
  channelSilent: false,
  busy: false,
  error: null,

  syncPermission: async () => {
    if (!get().supported) return "unknown";
    const Notifications = getNotificationsNative();
    if (!Notifications) {
      set({ permission: "unknown" });
      return "unknown";
    }
    try {
      const channelSilent = await ensureChannel();
      const permission = readPushPermission(await Notifications.getPermissionsAsync());
      set({ permission, channelSilent });
      return permission;
    } catch {
      // Expo Go on Android, or a build with no Firebase config. Push is simply
      // unavailable; the in-app list is unaffected and no card is drawn.
      set({ permission: "unknown" });
      return "unknown";
    }
  },

  enable: async () => {
    if (!get().supported || get().busy) return false;
    const Notifications = getNotificationsNative();
    if (!Notifications) return false;
    set({ busy: true, error: null });
    try {
      const channelSilent = await ensureChannel();
      // The dialog. Android 13+ shows it once and a refusal is effectively
      // permanent, which is why nothing calls this except an explicit tap on a
      // card that has already said what will arrive.
      const permission = readPushPermission(await Notifications.requestPermissionsAsync());
      set({ permission, channelSilent });
      if (permission !== "granted") {
        set({ busy: false });
        return false;
      }
    } catch (e) {
      set({ busy: false, error: errorText(e) });
      return false;
    }
    set({ busy: false });
    await get().registerIfGranted();
    return get().permission === "granted";
  },

  registerIfGranted: async () => {
    const generation = liveGeneration();
    const state = get();
    if (!state.supported || useSession.getState().signingOut) return;

    const platform = devicePlatform();
    if (!platform) return;

    const permission =
      state.permission === "unknown" ? await get().syncPermission() : state.permission;
    if (permission !== "granted") return;

    // A bearer means the customer is signed in and this registration names them.
    // Without one the phone is registered unclaimed, so an announcement can
    // still reach a handset nobody has signed in on.
    const signedIn = Boolean(await api.getAuthToken().catch(() => null));
    if (generation !== liveGeneration() || useSession.getState().signingOut) return;

    // The last failure stays until this attempt has an answer, so "Try again"
    // keeps its card (and says it is trying) instead of blinking away.
    set({ busy: true });
    try {
      const issued = await fetchToken();
      if (!issued) {
        set({ busy: false, error: "This phone did not return a notification token." });
        return;
      }
      const { token, provider } = issued;
      // Idempotent by contract, so no comparison against the stored token is
      // worth the risk of skipping a call the server never actually received.
      assertLiveGeneration(generation);
      if (useSession.getState().signingOut) return;
      if (signedIn) set({ token });
      await serializeDeviceMutation(async (signal) => {
        assertLiveGeneration(generation);
        if (useSession.getState().signingOut) return;
        // Sent on every registration, so an install from before the field
        // reports its channel at its next launch.
        const channel = appInstallChannel();
        if (signedIn) await api.registerDevice(token, platform, signal, provider, channel);
        else await api.registerDeviceUnclaimed(token, platform, signal, provider, channel);
      });
      assertLiveGeneration(generation);
      if (useSession.getState().signingOut) return;
      set({ token, claimed: signedIn, busy: false, error: null });
    } catch (e) {
      if (generation !== liveGeneration() || useSession.getState().signingOut) return;
      if (!signedIn && isUnclaimedRouteAbsent(e)) {
        // The provisional route is not deployed here. Nothing is wrong and
        // nobody is told: the phone registers for real at the next sign-in.
        set({ busy: false, error: null });
        return;
      }
      // A failed registration costs push until the next launch; it must never
      // interrupt the sign-in or the screen that triggered it.
      set({ busy: false, error: errorText(e) });
    }
  },

  resume: async () => {
    // An `enable()` in flight owns this: the OS dialog backgrounds the app, and
    // its return is answered by the dialog's own result, not by this.
    if (!get().supported || get().busy) return;
    const permission = await get().syncPermission();
    if (permission === "granted") await get().registerIfGranted();
  },

  adoptToken: async (token) => {
    if (token === get().token) return;
    set({ token });
    await get().registerIfGranted();
  },

  openChannelSettings: async () => {
    const pkg = Constants.expoConfig?.android?.package;
    if (Platform.OS === "android" && pkg) {
      try {
        await Linking.sendIntent("android.settings.CHANNEL_NOTIFICATION_SETTINGS", [
          { key: "android.provider.extra.APP_PACKAGE", value: pkg },
          { key: "android.provider.extra.CHANNEL_ID", value: PUSH_CHANNEL_ID },
        ]);
        return;
      } catch {
        // Some launchers refuse the channel page; the app's page still works.
      }
      try {
        await Linking.sendIntent("android.settings.APP_NOTIFICATION_SETTINGS", [
          { key: "android.provider.extra.APP_PACKAGE", value: pkg },
        ]);
        return;
      } catch {
        // Fall through to the app's settings page.
      }
    }
    try {
      await Linking.openSettings();
    } catch {
      // Nothing left to open; the card stays and says what to change.
    }
  },

  release: async () => {
    set({ token: null, claimed: false, busy: false, error: null });
    // The bearer is already gone, so this re-registers the phone unclaimed —
    // it stops receiving the previous person's order updates and stays
    // reachable for an announcement. Silent either way; nobody signing out is
    // waiting on it.
    await get().registerIfGranted();
  },
}));

/**
 * Never a raw error code.
 *
 * `device_token_too_long` tells a client nothing, and this text can reach the
 * card. Codes go through the same mapping every other screen uses.
 */
function errorText(e: unknown): string {
  return userFacingError(
    e,
    "Could not turn on notifications for this phone. Your updates still arrive in the app.",
  );
}
