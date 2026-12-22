import { waitFor } from "@testing-library/react-native";

import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import * as Updates from "expo-updates";
import { Linking, Platform } from "react-native";

import * as api from "@/lib/api";
import { ANDROID_IMPORTANCE_AUDIBLE, PUSH_CHANNEL_ID } from "@/lib/push";
import type { FirebaseMessaging } from "@/lib/firebaseMessaging";
import {
  usePush,
  pushSupported,
  serializeDeviceMutation,
  subscribePushTokenRotation,
} from "@/store/push";
import { useSession } from "@/store/session";

/**
 * An iPhone build with Firebase, when a test sets one. Null everywhere else,
 * which is Android and an iPhone build made without GoogleService-Info.plist.
 */
let mockFirebase: FirebaseMessaging | null = null;
jest.mock("@/lib/firebaseMessaging", () => ({
  getFirebaseMessaging: () => mockFirebase,
}));

/**
 * The registration lifecycle, against a mocked native module (jest.setup.js).
 *
 * The rules being checked are the ones that fail invisibly on a real phone:
 * a device registered before permission exists, a rotated token that never
 * reaches the server, and a sign-out that leaves the previous person's orders
 * arriving on the lock screen.
 */

const granted = { status: "granted", granted: true, canAskAgain: false };
const undetermined = { status: "undetermined", granted: false, canAskAgain: true };
const blocked = { status: "denied", granted: false, canAskAgain: false };

const mocked = Notifications as jest.Mocked<typeof Notifications>;

/**
 * This file is about Android.
 *
 * The jest-expo preset runs as iOS, and two of the rules below are Android's
 * alone: the notification channel, and the `platform` value that reaches
 * `POST /devices`. Pinning the platform is what lets them be asserted at all.
 */
beforeAll(() => {
  Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
});

beforeEach(() => {
  jest.clearAllMocks();
  useSession.setState({ signingOut: false });
  usePush.setState({
    supported: true,
    permission: "unknown",
    token: null,
    claimed: false,
    channelSilent: false,
    busy: false,
    error: null,
  });
  api.setToken("session-token");
  mocked.getPermissionsAsync.mockResolvedValue(undetermined as never);
  mocked.requestPermissionsAsync.mockResolvedValue(undetermined as never);
  mocked.getDevicePushTokenAsync.mockResolvedValue({
    type: "android",
    data: "fcm-token-a7c8d3f1",
  } as never);
});

afterEach(() => {
  api.setToken(null);
});

describe("native module isolation", () => {
  it("constructing the store does not touch the native module", () => {
    // The store is imported at the top of this file. If that evaluation required
    // expo-notifications to succeed, a throwing module would kill the suite.
    expect(usePush.getState().permission).toBe("unknown");
    expect(mocked.setNotificationChannelAsync).not.toHaveBeenCalled();
    expect(mocked.getPermissionsAsync).not.toHaveBeenCalled();
    expect(mocked.getDevicePushTokenAsync).not.toHaveBeenCalled();
  });
});

describe("pushSupported", () => {
  it("covers the two platforms this app ships to", () => {
    expect(pushSupported("android")).toBe(true);
    expect(pushSupported("ios")).toBe(true);
  });

  it("leaves web out — browser push needs a service worker this MVP has not shipped", () => {
    expect(pushSupported("web")).toBe(false);
  });
});

describe("registerIfGranted", () => {
  it("registers the FCM token against the account once permission is granted", async () => {
    mocked.getPermissionsAsync.mockResolvedValue(granted as never);
    const register = jest.spyOn(api, "registerDevice").mockResolvedValue({
      device: {
        id: "dev_1",
        userId: "user_client",
        platform: "android",
        tokenTail: "a7c8d3f1",
        createdAt: "2026-08-11T02:00:00.000Z",
        updatedAt: "2026-08-11T02:00:00.000Z",
      },
      created: true,
      reassigned: false,
    });

    await usePush.getState().registerIfGranted();

    expect(register).toHaveBeenCalledWith("fcm-token-a7c8d3f1", "android", expect.any(AbortSignal), "fcm", "apk");
    expect(usePush.getState().token).toBe("fcm-token-a7c8d3f1");
    expect(usePush.getState().claimed).toBe(true);
    expect(usePush.getState().error).toBeNull();
    register.mockRestore();
  });

  it.each(["build flag", "native channel"])("registers for Play releases from the %s", async (source) => {
    const channel = jest.replaceProperty(Updates, "channel", source === "native channel" ? "production-play" : null);
    if (source === "build flag") process.env.EXPO_PUBLIC_APP_DISTRIBUTION = "play";
    mocked.getPermissionsAsync.mockResolvedValue(granted as never);
    const register = jest.spyOn(api, "registerDevice").mockResolvedValue({} as never);
    try {
      await usePush.getState().registerIfGranted();
      expect(register).toHaveBeenCalledWith("fcm-token-a7c8d3f1", "android", expect.any(AbortSignal), "fcm", "play");
    } finally {
      channel.restore();
      delete process.env.EXPO_PUBLIC_APP_DISTRIBUTION;
      register.mockRestore();
    }
  });

  it("sends installChannel in the POST /devices body, and nothing when it is unknown", async () => {
    const fetchMock = global.fetch as jest.Mock;
    fetchMock.mockResolvedValue({ ok: true, status: 201, text: async () => "" });
    try {
      await api.registerDeviceUnclaimed("tok", "android", undefined, "fcm", "play");
      expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
        token: "tok",
        platform: "android",
        appRole: "client",
        tokenProvider: "fcm",
        installChannel: "play",
      });
      await api.registerDeviceUnclaimed("tok", "web", undefined, "fcm", null);
      expect(JSON.parse(fetchMock.mock.calls[1][1].body)).not.toHaveProperty("installChannel");
    } finally {
      fetchMock.mockReset();
    }
  });

  it("does not register a phone that has not granted permission", async () => {
    const register = jest.spyOn(api, "registerDevice");
    await usePush.getState().registerIfGranted();
    expect(register).not.toHaveBeenCalled();
    expect(usePush.getState().permission).toBe("undetermined");
    register.mockRestore();
  });

  it("claims a Clerk-authenticated installation without a legacy token", async () => {
    api.setToken(null);
    api.setTokenProvider(async () => "clerk-bearer");
    usePush.setState({ permission: "granted" });
    const claim = jest.spyOn(api, "registerDevice").mockResolvedValue({} as never);
    await usePush.getState().registerIfGranted();
    expect(claim).toHaveBeenCalledWith("fcm-token-a7c8d3f1", "android", expect.any(AbortSignal), "fcm", "apk");
    expect(usePush.getState().claimed).toBe(true);
    claim.mockRestore();
    api.setTokenProvider(null);
  });

  it("registers unclaimed when nobody is signed in", async () => {
    // A customer that installs GRIDGO and never signs in still has to hear
    // "there is a new version". No bearer exists, so the phone goes on the
    // unclaimed list and signing in claims the same token.
    api.setToken(null);
    mocked.getPermissionsAsync.mockResolvedValue(granted as never);
    const claimed = jest.spyOn(api, "registerDevice");
    const unclaimed = jest.spyOn(api, "registerDeviceUnclaimed").mockResolvedValue(undefined);

    await usePush.getState().registerIfGranted();

    expect(unclaimed).toHaveBeenCalledWith("fcm-token-a7c8d3f1", "android", expect.any(AbortSignal), "fcm", "apk");
    expect(claimed).not.toHaveBeenCalled();
    expect(usePush.getState().token).toBe("fcm-token-a7c8d3f1");
    expect(usePush.getState().claimed).toBe(false);
    claimed.mockRestore();
    unclaimed.mockRestore();
  });

  it("claims the same token the moment a customer signs in", async () => {
    mocked.getPermissionsAsync.mockResolvedValue(granted as never);
    usePush.setState({ permission: "granted", token: "fcm-token-a7c8d3f1", claimed: false });
    const claimed = jest.spyOn(api, "registerDevice").mockResolvedValue({} as never);

    await usePush.getState().registerIfGranted();

    expect(claimed).toHaveBeenCalledWith("fcm-token-a7c8d3f1", "android", expect.any(AbortSignal), "fcm", "apk");
    expect(usePush.getState().claimed).toBe(true);
    claimed.mockRestore();
  });

  it("says nothing when unauthenticated registration is not deployed yet", async () => {
    // The route is provisional. A deployment without it answers 401, and that
    // is GRIDGO's schedule, not something a customer did — so no error is set
    // and nothing is shown. The phone registers for real at the next sign-in.
    api.setToken(null);
    mocked.getPermissionsAsync.mockResolvedValue(granted as never);
    for (const status of [401, 403, 404, 405]) {
      usePush.setState({ token: null, claimed: false, error: null });
      const unclaimed = jest
        .spyOn(api, "registerDeviceUnclaimed")
        .mockRejectedValue(new api.ApiError(status, { error: "unauthorized" }));

      await expect(usePush.getState().registerIfGranted()).resolves.toBeUndefined();

      expect(usePush.getState().error).toBeNull();
      expect(usePush.getState().token).toBeNull();
      expect(usePush.getState().busy).toBe(false);
      unclaimed.mockRestore();
    }
  });

  it("creates the channel before reading permission", async () => {
    // Android 8+ drops a message naming a channel that does not exist, and the
    // Android 13 dialog does not appear until one does. Ordering is the whole
    // point, so it is asserted rather than assumed.
    mocked.getPermissionsAsync.mockResolvedValue(granted as never);
    jest.spyOn(api, "registerDevice").mockResolvedValue({} as never);

    await usePush.getState().registerIfGranted();

    expect(mocked.setNotificationChannelAsync).toHaveBeenCalledWith(
      PUSH_CHANNEL_ID,
      expect.objectContaining({ name: expect.any(String) }),
    );
    const channelOrder = mocked.setNotificationChannelAsync.mock.invocationCallOrder[0];
    const permissionOrder = mocked.getPermissionsAsync.mock.invocationCallOrder[0];
    expect(channelOrder).toBeLessThan(permissionOrder);
  });

  it("survives a native module that throws — Expo Go has no remote push at all", async () => {
    // Android push was removed from Expo Go in SDK 53 and the module throws
    // rather than warns. That must cost push and nothing else.
    mocked.getPermissionsAsync.mockRejectedValue(new Error("Expo Go does not support push"));
    await expect(usePush.getState().registerIfGranted()).resolves.toBeUndefined();
    expect(usePush.getState().permission).toBe("unknown");
  });

  it("keeps a failed registration to itself", async () => {
    // A sign-in must not fail because FCM did.
    mocked.getPermissionsAsync.mockResolvedValue(granted as never);
    const register = jest
      .spyOn(api, "registerDevice")
      .mockRejectedValue(new api.ApiError(400, { error: "device_token_too_long" }));

    await expect(usePush.getState().registerIfGranted()).resolves.toBeUndefined();

    // Plain language, never the raw code: this string can reach the card.
    expect(usePush.getState().error).not.toMatch(/device_token_too_long/);
    expect(usePush.getState().error).toMatch(/still arrive in the app/i);
    expect(usePush.getState().busy).toBe(false);
    register.mockRestore();
  });
});

describe("the notification channel (gridgo-client#231)", () => {
  const channel = (importance: number, sound: string | null) =>
    ({ id: PUSH_CHANNEL_ID, importance, sound }) as never;

  it("is created audible: high importance, vibration, and Android's default sound", async () => {
    mocked.getPermissionsAsync.mockResolvedValue(granted as never);
    jest.spyOn(api, "registerDevice").mockResolvedValue({} as never);

    await usePush.getState().registerIfGranted();

    const options = mocked.setNotificationChannelAsync.mock.calls[0][1];
    expect(options.importance).toBe(Notifications.AndroidImportance.HIGH);
    expect(options.enableVibrate).toBe(true);
    // No `sound` key is Android's default sound; `null` would be silence and
    // any string is read as a custom file that does not exist.
    expect(options).not.toHaveProperty("sound");
  });

  it("uses Expo's own number for the lowest audible importance", () => {
    const actual = jest.requireActual<typeof import("expo-notifications/build/NotificationChannelManager.types")>(
      "expo-notifications/build/NotificationChannelManager.types",
    );
    expect(ANDROID_IMPORTANCE_AUDIBLE).toBe(actual.AndroidImportance.DEFAULT);
  });

  it.each([
    ["set to Silent", channel(4, "default")],
    ["blocked", channel(2, "default")],
    ["left with no sound", channel(6, null)],
  ])("notices a channel the person has %s", async (_case, existing) => {
    mocked.getNotificationChannelAsync.mockResolvedValueOnce(existing);
    await usePush.getState().syncPermission();
    expect(usePush.getState().channelSilent).toBe(true);
  });

  it("trusts a channel that still sounds", async () => {
    usePush.setState({ channelSilent: true });
    mocked.getNotificationChannelAsync.mockResolvedValueOnce(channel(6, "default"));
    await usePush.getState().syncPermission();
    expect(usePush.getState().channelSilent).toBe(false);
  });

  it("opens the channel's own settings page", async () => {
    const config = Constants.expoConfig!;
    config.android = { package: "ph.gridgo.client" };
    const send = jest.spyOn(Linking, "sendIntent").mockResolvedValue(undefined);
    await usePush.getState().openChannelSettings();
    delete config.android;
    expect(send).toHaveBeenCalledWith("android.settings.CHANNEL_NOTIFICATION_SETTINGS", [
      { key: "android.provider.extra.APP_PACKAGE", value: "ph.gridgo.client" },
      { key: "android.provider.extra.CHANNEL_ID", value: PUSH_CHANNEL_ID },
    ]);
    send.mockRestore();
  });

  it("registers an iOS token as APNs, which is what Expo returns there", async () => {
    mocked.getPermissionsAsync.mockResolvedValue(granted as never);
    mocked.getDevicePushTokenAsync.mockResolvedValueOnce({ type: "ios", data: "a".repeat(64) } as never);
    const register = jest.spyOn(api, "registerDevice").mockResolvedValue({} as never);
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    try {
      await usePush.getState().registerIfGranted();
    } finally {
      Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
    }

    expect(register).toHaveBeenCalledWith("a".repeat(64), "ios", expect.any(AbortSignal), "apns", "ios");
    register.mockRestore();
  });

  it("registers Firebase's FCM token on an iPhone build with Firebase", async () => {
    // The API sends through FCM HTTP v1, which cannot address a raw APNs
    // token. With Firebase in the build, the iPhone hands over an FCM token
    // and is filed exactly like an Android phone.
    mocked.getPermissionsAsync.mockResolvedValue(granted as never);
    mockFirebase = {
      getToken: jest.fn(async () => "fcm-ios-token-9b1e"),
      onTokenRefresh: jest.fn(() => () => undefined),
    };
    const register = jest.spyOn(api, "registerDevice").mockResolvedValue({} as never);
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    try {
      await usePush.getState().registerIfGranted();
    } finally {
      Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
      mockFirebase = null;
    }

    expect(register).toHaveBeenCalledWith("fcm-ios-token-9b1e", "ios", expect.any(AbortSignal), "fcm", "ios");
    expect(mocked.getDevicePushTokenAsync).not.toHaveBeenCalled();
    expect(usePush.getState().token).toBe("fcm-ios-token-9b1e");
    register.mockRestore();
  });

  it("gives Firebase this launch's APNs token to wait on, from Expo", async () => {
    // Firebase cannot issue an FCM token before it has the APNs token. The
    // reader it is handed is Expo's own call, which waits for Apple.
    mocked.getPermissionsAsync.mockResolvedValue(granted as never);
    mocked.getDevicePushTokenAsync.mockResolvedValue({ type: "ios", data: "b".repeat(64) } as never);
    let handed: string | null = null;
    mockFirebase = {
      getToken: jest.fn(async (apnsToken: () => Promise<string | null>) => {
        handed = await apnsToken();
        return "fcm-ios-token-after-apns";
      }),
      onTokenRefresh: jest.fn(() => () => undefined),
    };
    const register = jest.spyOn(api, "registerDevice").mockResolvedValue({} as never);
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    try {
      await usePush.getState().registerIfGranted();
    } finally {
      Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
      mockFirebase = null;
    }

    expect(handed).toBe("b".repeat(64));
    expect(register).toHaveBeenCalledWith("fcm-ios-token-after-apns", "ios", expect.any(AbortSignal), "fcm", "ios");
    expect(usePush.getState().error).toBeNull();
    register.mockRestore();
  });

  it("reports a failure only once the attempt has failed, and keeps it showing while Try again runs", async () => {
    mocked.getPermissionsAsync.mockResolvedValue(granted as never);
    let fail: (error: Error) => void = () => undefined;
    mockFirebase = {
      getToken: jest.fn(() => new Promise<string>((_, reject) => (fail = reject))),
      onTokenRefresh: jest.fn(() => () => undefined),
    };
    const register = jest.spyOn(api, "registerDevice").mockResolvedValue({} as never);
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    try {
      const first = usePush.getState().registerIfGranted();
      await new Promise((resolve) => setTimeout(resolve, 0));
      // Still trying: nothing has failed yet, so nothing is said.
      expect(usePush.getState()).toMatchObject({ busy: true, error: null });
      fail(new Error("No APNS token specified before fetching FCM Token"));
      await first;
      expect(usePush.getState().busy).toBe(false);
      expect(usePush.getState().error).toBeTruthy();

      // Try again: the card keeps its failure while the new attempt runs…
      let land: (token: string) => void = () => undefined;
      (mockFirebase.getToken as jest.Mock).mockReturnValue(new Promise<string>((resolve) => (land = resolve)));
      const retry = usePush.getState().registerIfGranted();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(usePush.getState()).toMatchObject({ busy: true, error: expect.any(String) });
      land("fcm-ios-token-retry");
      await retry;
      // …and a registration that lands clears it.
      expect(usePush.getState()).toMatchObject({ busy: false, error: null, token: "fcm-ios-token-retry" });
    } finally {
      Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
      mockFirebase = null;
    }
    register.mockRestore();
  });
});

describe("subscribePushTokenRotation", () => {
  it("follows expo-notifications' token where there is no Firebase", () => {
    const heard: string[] = [];
    const unsubscribe = subscribePushTokenRotation((token) => heard.push(token));
    const listener = mocked.addPushTokenListener.mock.calls[0][0];
    listener({ type: "android", data: "rotated-fcm" } as never);
    listener({ type: "android", data: "" } as never);
    unsubscribe();

    expect(heard).toEqual(["rotated-fcm"]);
    const subscription = mocked.addPushTokenListener.mock.results[0].value as { remove: jest.Mock };
    expect(subscription.remove).toHaveBeenCalled();
  });

  it("follows Firebase, never the APNs token, on an iPhone build with Firebase", () => {
    let refresh: ((token: string) => void) | undefined;
    const stop = jest.fn();
    mockFirebase = {
      getToken: jest.fn(async () => "unused"),
      onTokenRefresh: jest.fn((listener) => {
        refresh = listener;
        return stop;
      }),
    };
    const heard: string[] = [];
    try {
      const unsubscribe = subscribePushTokenRotation((token) => heard.push(token));
      refresh?.("rotated-fcm-ios");
      unsubscribe();
    } finally {
      mockFirebase = null;
    }

    expect(heard).toEqual(["rotated-fcm-ios"]);
    expect(stop).toHaveBeenCalled();
    expect(mocked.addPushTokenListener).not.toHaveBeenCalled();
  });
});

describe("enable", () => {
  it("raises the dialog and registers when the person says yes", async () => {
    mocked.requestPermissionsAsync.mockResolvedValue(granted as never);
    mocked.getPermissionsAsync.mockResolvedValue(granted as never);
    const register = jest.spyOn(api, "registerDevice").mockResolvedValue({} as never);

    await expect(usePush.getState().enable()).resolves.toBe(true);

    expect(mocked.requestPermissionsAsync).toHaveBeenCalled();
    expect(register).toHaveBeenCalledWith("fcm-token-a7c8d3f1", "android", expect.any(AbortSignal), "fcm", "apk");
    register.mockRestore();
  });

  it("records a refusal as blocked and registers nothing", async () => {
    mocked.requestPermissionsAsync.mockResolvedValue(blocked as never);
    const register = jest.spyOn(api, "registerDevice");

    await expect(usePush.getState().enable()).resolves.toBe(false);

    expect(usePush.getState().permission).toBe("blocked");
    expect(usePush.getState().busy).toBe(false);
    expect(register).not.toHaveBeenCalled();
    register.mockRestore();
  });
});

describe("resume", () => {
  it("registers a phone that came back from settings with notifications on", async () => {
    // The blocked card sent the person to the phone's settings. Nothing in the
    // app is tapped on the way back: returning to the foreground is the cue.
    usePush.setState({ permission: "blocked" });
    mocked.getPermissionsAsync.mockResolvedValue(granted as never);
    const register = jest.spyOn(api, "registerDevice").mockResolvedValue(undefined as never);

    await usePush.getState().resume();

    expect(usePush.getState().permission).toBe("granted");
    expect(register).toHaveBeenCalledWith("fcm-token-a7c8d3f1", "android", expect.anything(), "fcm", "apk");
    expect(mocked.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("registers again on every foreground once granted", async () => {
    usePush.setState({ permission: "granted", token: "fcm-token-a7c8d3f1", claimed: true });
    mocked.getPermissionsAsync.mockResolvedValue(granted as never);
    const register = jest.spyOn(api, "registerDevice").mockResolvedValue(undefined as never);

    await usePush.getState().resume();

    expect(register).toHaveBeenCalledTimes(1);
  });

  it("re-reads a refusal without registering or raising anything", async () => {
    mocked.getPermissionsAsync.mockResolvedValue(blocked as never);
    const register = jest.spyOn(api, "registerDevice");

    await usePush.getState().resume();

    expect(usePush.getState().permission).toBe("blocked");
    expect(register).not.toHaveBeenCalled();
    expect(mocked.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("leaves the return from the OS dialog to the ask that raised it", async () => {
    usePush.setState({ busy: true });
    await usePush.getState().resume();
    expect(mocked.getPermissionsAsync).not.toHaveBeenCalled();
  });
});

describe("adoptToken", () => {
  it("re-registers when Firebase reissues the token", async () => {
    // The silent failure: a rotated token stops delivering and nothing looks
    // wrong until somebody notices they stopped being told anything.
    usePush.setState({ permission: "granted", token: "old-token" });
    mocked.getDevicePushTokenAsync.mockResolvedValue({
      type: "android",
      data: "rotated-token",
    } as never);
    const register = jest.spyOn(api, "registerDevice").mockResolvedValue({} as never);

    await usePush.getState().adoptToken("rotated-token");

    expect(register).toHaveBeenCalledWith("rotated-token", "android", expect.any(AbortSignal), "fcm", "apk");
    register.mockRestore();
  });

  it("ignores a rotation event for the token it already holds", async () => {
    usePush.setState({ permission: "granted", token: "same-token" });
    const register = jest.spyOn(api, "registerDevice");
    await usePush.getState().adoptToken("same-token");
    expect(register).not.toHaveBeenCalled();
    register.mockRestore();
  });
});

describe("signing out", () => {
  it("sends the device token with the sign-out so the phone stops receiving", async () => {
    // It has to ride along with logout: afterwards the bearer token is dead,
    // so POST /devices/unregister could no longer authenticate and this phone
    // would keep waking up for the previous person's orders.
    usePush.setState({ token: "fcm-token-a7c8d3f1", claimed: true, permission: "granted" });
    useSession.setState({
      user: { id: "u1", email: "c@gridgo.local", name: "Client", role: "client" },
    });
    const logout = jest.spyOn(api, "logout").mockResolvedValue(undefined);
    const unclaimed = jest.spyOn(api, "registerDeviceUnclaimed").mockResolvedValue(undefined);

    await useSession.getState().logout();

    expect(logout).toHaveBeenCalledWith("fcm-token-a7c8d3f1", expect.any(Promise));
    expect(useSession.getState().user).toBeNull();
    expect(usePush.getState().claimed).toBe(false);
    logout.mockRestore();
    unclaimed.mockRestore();
  });

  it("waits for an in-flight device claim before releasing that account", async () => {
    usePush.setState({ permission: "granted" });
    useSession.setState({ user: { id: "owner", role: "client" } as never });
    let finish!: () => void;
    const claim = jest.spyOn(api, "registerDevice").mockImplementation(() => new Promise((resolve) => {
      finish = () => resolve({} as never);
    }));
    const release = jest.spyOn(api, "logout").mockResolvedValue(undefined);
    const registration = usePush.getState().registerIfGranted();
    await waitFor(() => expect(claim).toHaveBeenCalled());
    const leaving = useSession.getState().logout();
    expect(release).not.toHaveBeenCalled();
    finish();
    await registration;
    await leaving;
    expect(release).toHaveBeenCalledWith("fcm-token-a7c8d3f1", expect.any(Promise));
    expect(usePush.getState().claimed).toBe(false);
    claim.mockRestore();
    release.mockRestore();
  });

  it("signs out normally on a phone that never had a token", async () => {
    useSession.setState({
      user: { id: "u1", email: "c@gridgo.local", name: "Client", role: "client" },
    });
    const logout = jest.spyOn(api, "logout").mockResolvedValue(undefined);

    await useSession.getState().logout();

    expect(logout).toHaveBeenCalledWith(null, expect.any(Promise));
    logout.mockRestore();
  });

  it("puts the phone back on the unclaimed list rather than off it entirely", async () => {
    // Signing out is not uninstalling. The phone must stop receiving the
    // previous person's orders and stay reachable for "there is a new
    // version" — which is one unclaimed registration, not none.
    api.setToken(null);
    usePush.setState({ permission: "granted", token: "fcm-token-a7c8d3f1", claimed: true });
    const unclaimed = jest.spyOn(api, "registerDeviceUnclaimed").mockResolvedValue(undefined);

    await usePush.getState().release();

    expect(unclaimed).toHaveBeenCalledWith("fcm-token-a7c8d3f1", "android", expect.any(AbortSignal), "fcm", "apk");
    expect(usePush.getState().claimed).toBe(false);
    unclaimed.mockRestore();
  });
});

it("does not reclaim a device while Clerk is still signing out", async () => {
  useSession.setState({ signingOut: true });
  api.setTokenProvider(async () => "departing-clerk-bearer");
  usePush.setState({ permission: "granted" });
  const claim = jest.spyOn(api, "registerDevice").mockResolvedValue({} as never);
  await usePush.getState().registerIfGranted();
  expect(claim).not.toHaveBeenCalled();
  claim.mockRestore();
  api.setTokenProvider(null);
});

it("checks sign-out again when a queued registration starts", async () => {
  let finish!: () => void;
  const barrier = serializeDeviceMutation(() => new Promise<void>((resolve) => { finish = resolve; }));
  usePush.setState({ permission: "granted" });
  const claim = jest.spyOn(api, "registerDevice").mockResolvedValue({} as never);
  const registration = usePush.getState().registerIfGranted();
  await waitFor(() => expect(usePush.getState().token).toBe("fcm-token-a7c8d3f1"));
  useSession.setState({ signingOut: true });
  finish();
  await barrier;
  await registration;
  expect(claim).not.toHaveBeenCalled();
  claim.mockRestore();
});

it("aborts a stalled unclaimed registration and lets the queue continue", async () => {
  jest.useFakeTimers();
  api.setToken(null);
  usePush.setState({ permission: "granted" });
  let signal!: AbortSignal;
  const unclaimed = jest.spyOn(api, "registerDeviceUnclaimed").mockImplementation((_token, _platform, requestSignal) => {
    signal = requestSignal!;
    return new Promise(() => {});
  });
  const registration = usePush.getState().registerIfGranted();
  await jest.advanceTimersByTimeAsync(1);
  const next = jest.fn(async () => undefined);
  const queued = serializeDeviceMutation(next);
  await jest.advanceTimersByTimeAsync(20_000);
  await registration;
  await queued;
  expect(signal.aborted).toBe(true);
  expect(next).toHaveBeenCalledTimes(1);
  expect(usePush.getState().busy).toBe(false);
  unclaimed.mockRestore();
  jest.useRealTimers();
});
