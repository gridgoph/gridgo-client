/**
 * Firebase Cloud Messaging on iPhone.
 *
 * gridgo-api sends every push through FCM HTTP v1. On Android that already
 * reaches the phone, because expo-notifications returns an FCM token. On iOS
 * expo-notifications returns the raw APNs token, which FCM cannot address, so
 * the iPhone build asks Firebase for an FCM token instead and the same sender,
 * token type and payload serve both platforms. Firebase maps that token to the
 * APNs token itself, using the APNs key uploaded to the Firebase project.
 *
 * Everything else about push stays with expo-notifications: the permission
 * dialog, the foreground handler and the tap that opens an order.
 *
 * Never imported statically by anything that loads at launch, and never
 * trusted to exist: Expo Go has no Firebase, and a build made without
 * `GoogleService-Info.plist` has the native module but no configured app
 * (`plugins/withIosStoreBuild.js` leaves `FirebaseApp.configure()` out of it).
 * Both answer null, and `store/push.ts` falls back to what it did before.
 */

import type { FirebaseMessaging } from "./firebaseMessaging";

export type { FirebaseMessaging } from "./firebaseMessaging";

type FirebaseAppNative = typeof import("@react-native-firebase/app");
type FirebaseMessagingNative = typeof import("@react-native-firebase/messaging");

let cached: FirebaseMessaging | null | undefined;

/** Firebase's copy of the APNs token, or null when Apple has not answered (or it cannot be read). */
async function readApnsToken(
  native: FirebaseMessagingNative,
  messaging: ReturnType<FirebaseMessagingNative["getMessaging"]>,
): Promise<string | null> {
  try {
    return (await native.getAPNSToken(messaging)) || null;
  } catch {
    return null;
  }
}

export function getFirebaseMessaging(): FirebaseMessaging | null {
  if (cached !== undefined) return cached;
  cached = null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Must stay lazy: Expo Go has no Firebase.
    const app = require("@react-native-firebase/app") as FirebaseAppNative;
    // No configured app means the build had no GoogleService-Info.plist.
    if (app.getApps().length === 0) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Same as above.
    const native = require("@react-native-firebase/messaging") as FirebaseMessagingNative;
    const messaging = native.getMessaging();
    cached = {
      getToken: async (apnsToken) => {
        // Firebase registers with APNs by itself at launch; asking again is
        // harmless and covers a launch where that had not finished yet.
        if (!native.isDeviceRegisteredForRemoteMessages(messaging)) {
          await native.registerDeviceForRemoteMessages(messaging);
        }
        // "Registered" is UIKit's memory of an earlier launch, not this
        // launch's APNs token. Asked before Apple has answered, Firebase fails
        // with "No APNS token specified before fetching FCM Token" — which is
        // what showed iPhones the "not registered for notifications" card
        // on every cold start. So wait for the token, and if Firebase's own
        // hook has not passed it on, hand it over directly.
        if (!(await readApnsToken(native, messaging))) {
          const token = await apnsToken();
          if (token) await native.setAPNSToken(messaging, token);
        }
        return native.getToken(messaging);
      },
      onTokenRefresh: (listener) => native.onTokenRefresh(messaging, listener),
    };
  } catch {
    cached = null;
  }
  return cached;
}
