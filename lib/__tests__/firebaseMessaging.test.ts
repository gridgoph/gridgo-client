/**
 * The iPhone build's Firebase token source (`lib/firebaseMessaging.ios.ts`).
 *
 * What it must never do is throw: Expo Go has no Firebase, and a build made
 * without GoogleService-Info.plist has the module but no configured app. Both
 * must read as "no Firebase", so push falls back to what it did before.
 */

type Loaded = typeof import("../firebaseMessaging.ios");

const getApps = jest.fn<unknown[], []>(() => []);
const messagingInstance = { name: "messaging" };
const native = {
  getMessaging: jest.fn(() => messagingInstance),
  isDeviceRegisteredForRemoteMessages: jest.fn(() => false),
  registerDeviceForRemoteMessages: jest.fn(async () => undefined),
  getAPNSToken: jest.fn<Promise<string | null>, []>(async () => "a".repeat(64)),
  setAPNSToken: jest.fn(async () => undefined),
  getToken: jest.fn(async () => "fcm-ios-token"),
  onTokenRefresh: jest.fn(() => () => undefined),
};

function load(): Loaded {
  let loaded: Loaded | undefined;
  jest.isolateModules(() => {
    jest.doMock("@react-native-firebase/app", () => ({ getApps }));
    jest.doMock("@react-native-firebase/messaging", () => native);
    loaded = require("../firebaseMessaging.ios") as Loaded;
  });
  return loaded!;
}

/** Expo's read of this launch's APNs token; unused while Firebase already holds one. */
const apnsToken = jest.fn(async (): Promise<string | null> => "e".repeat(64));

beforeEach(() => {
  jest.clearAllMocks();
  getApps.mockReturnValue([]);
  native.getAPNSToken.mockResolvedValue("a".repeat(64));
});

it("is absent when the build has no configured Firebase app", () => {
  expect(load().getFirebaseMessaging()).toBeNull();
  expect(native.getMessaging).not.toHaveBeenCalled();
});

it("is absent, not thrown, when the native module will not load", () => {
  getApps.mockImplementation(() => {
    throw new Error("Native module RNFBAppModule not found");
  });
  expect(load().getFirebaseMessaging()).toBeNull();
});

it("registers with APNs before asking for the FCM token", async () => {
  getApps.mockReturnValue([{ name: "[DEFAULT]" }]);
  const firebase = load().getFirebaseMessaging();

  await expect(firebase?.getToken(apnsToken)).resolves.toBe("fcm-ios-token");
  expect(native.registerDeviceForRemoteMessages).toHaveBeenCalledWith(messagingInstance);
  expect(native.getToken).toHaveBeenCalledWith(messagingInstance);
});

it("does not register twice once the phone already is", async () => {
  getApps.mockReturnValue([{ name: "[DEFAULT]" }]);
  native.isDeviceRegisteredForRemoteMessages.mockReturnValue(true);
  await load().getFirebaseMessaging()?.getToken(apnsToken);
  expect(native.registerDeviceForRemoteMessages).not.toHaveBeenCalled();
});

it("passes token refreshes through", () => {
  getApps.mockReturnValue([{ name: "[DEFAULT]" }]);
  const listener = jest.fn();
  load().getFirebaseMessaging()?.onTokenRefresh(listener);
  expect(native.onTokenRefresh).toHaveBeenCalledWith(messagingInstance, listener);
});

/*
 * UIKit's "registered" outlives a relaunch, so Firebase used to be asked for
 * an FCM token before Apple had answered this launch. It failed with "No APNS
 * token specified before fetching FCM Token", and the iPhone showed the
 * not-registered card on every cold start.
 */
it("hands Firebase this launch's APNs token when its own hook has not, before asking for the FCM token", async () => {
  getApps.mockReturnValue([{ name: "[DEFAULT]" }]);
  native.isDeviceRegisteredForRemoteMessages.mockReturnValue(true);
  native.getAPNSToken.mockResolvedValue(null);

  await expect(load().getFirebaseMessaging()?.getToken(apnsToken)).resolves.toBe("fcm-ios-token");

  expect(apnsToken).toHaveBeenCalledTimes(1);
  expect(native.setAPNSToken).toHaveBeenCalledWith(messagingInstance, "e".repeat(64));
  expect(native.setAPNSToken.mock.invocationCallOrder[0]).toBeLessThan(native.getToken.mock.invocationCallOrder[0]);
});

it("leaves Firebase alone when it already holds the APNs token", async () => {
  getApps.mockReturnValue([{ name: "[DEFAULT]" }]);
  await load().getFirebaseMessaging()?.getToken(apnsToken);
  expect(apnsToken).not.toHaveBeenCalled();
  expect(native.setAPNSToken).not.toHaveBeenCalled();
});

it("lets Apple's refusal through, so the card reports a registration that really failed", async () => {
  getApps.mockReturnValue([{ name: "[DEFAULT]" }]);
  native.getAPNSToken.mockRejectedValue(new Error("unregistered"));
  const refusal = new Error("no valid aps-environment entitlement string found for application");

  await expect(load().getFirebaseMessaging()?.getToken(() => Promise.reject(refusal))).rejects.toBe(refusal);
  expect(native.getToken).not.toHaveBeenCalled();
});
