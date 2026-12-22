/**
 * Push notifications: everything decidable without the native module.
 *
 * `GET /notifications` and the SSE stream only reach a phone while the app is
 * open. Push is the third delivery leg — the server sends the same notification
 * record through FCM HTTP v1 to every device the owner has registered, so it
 * arrives with the app closed and the screen locked. See
 * `docs/OPERATIONAL_MODEL_V2_API.md` § "Push notifications" in **gridgo-api**
 * for the contract; it is authoritative and this file must not drift from it.
 *
 * Nothing here imports `expo-notifications`, so every rule below is unit-tested
 * without a native runtime. `store/push.ts` is the thin layer that does talk to
 * the module. Two of the three GRIDGO apps still have to be written: everything
 * in this file is reusable **except `pushTargetRoute`**, which names this app's
 * routes, and the copy, which names this app's audience.
 */

import { isGroupNotification } from "@/lib/expressGroup";
import { Platform } from "react-native";

import { CHAT_LIST_ROUTE, isChatThreadId } from "@/lib/chatThreads";
import { DELIVERY_CHAT_ROUTE } from "@/lib/deliveryChat";
import { SHOP_CHAT_NOTIFICATION_TYPE, SHOP_CHAT_ROUTE } from "@/lib/shopChat";
import { APPLICATION_ROUTE, isApplicationNotification } from "@/lib/organization";
import { ACK_RECEIPT_NOTIFICATION_TYPE, acknowledgementReceiptHref } from "@/lib/acknowledgementReceipt";
import { receiptNoticeHref } from "@/lib/receipt";
import { isSurveyNotification, surveyRoute } from "@/lib/survey";
import { isMemberNotification, MY_ORGS_ROUTE } from "@/lib/memberships";
import {
  isOfficerMemberNotification,
  MEMBERS_ROUTE,
  partnershipRoute,
} from "@/lib/organizationMembers";
import { opensVoucherWallet, VOUCHERS_ROUTE } from "@/lib/vouchers";
import { isQuoteNotification, QUOTES_ROUTE } from "@/lib/quoteRequests";
import { PLAY_OPTIN_PUSH_TYPE, PLAY_OPTIN_ROUTE } from "@/lib/playOptin";

/**
 * The Android channel the server names in every message.
 *
 * `android.notification.channel_id` is `gridgo_default` on the server side, and
 * **a message naming a channel the app has not created is downgraded or dropped
 * on Android 8+**. The channel must therefore exist before a token is ever
 * requested — which is also what makes the Android 13 permission dialog
 * appear at all, since it does not show until a channel exists.
 *
 * Keep this identifier identical in all three apps: it is the server's string,
 * not each app's.
 */
export const PUSH_CHANNEL_ID = "gridgo_default";

/**
 * Channel presentation. Importance is high — these are SLA-bearing updates and
 * messages from a rider at the door, so they sound, vibrate and show a banner.
 *
 * The sound is Android's default, which is what a channel gets when no `sound`
 * is passed. Do not pass `sound: "default"`: expo-notifications reads any
 * string as a custom file name and logs that `default` is missing.
 */
export const PUSH_CHANNEL = {
  name: "Order updates",
  description:
    "Messages from your rider and GRIDGO Operations, artwork checks, payment confirmations and delivery progress.",
  vibrationPattern: [0, 250, 250, 250],
} as const;

/**
 * `AndroidImportance.DEFAULT` in expo-notifications — the lowest importance
 * that makes a sound. Android's own scale is shifted by one in Expo's enum,
 * so this is Expo's number, checked against the module in `store/push.ts`'s
 * tests rather than imported, because this file must not load the module.
 */
export const ANDROID_IMPORTANCE_AUDIBLE = 5;

/**
 * Whether the phone has silenced GRIDGO's channel.
 *
 * Android 8+ hands a channel to the person once it exists: re-creating it
 * with a sound changes nothing, and the server's `sound: "default"` cannot
 * override it either. A channel set to "Silent" drops below the audible
 * importance; one with its sound set to "None" keeps the importance and loses
 * the sound. Either way a rider's message arrives without a buzz, which is
 * exactly how messages were missed (gridgo-client#231). Only the phone's own
 * settings can undo it, so all the app can do is notice and say so.
 */
export function pushChannelSilent(
  channel: { importance?: number | null; sound?: string | null } | null | undefined,
): boolean {
  if (!channel) return false;
  if (typeof channel.importance === "number" && channel.importance < ANDROID_IMPORTANCE_AUDIBLE) {
    return true;
  }
  return channel.sound === null;
}

/**
 * Whether this runtime is Expo Go.
 *
 * Expo Go Android SDK 53 throws when `expo-notifications` is first imported,
 * not when a native method is called. A throw must cost push, never the app,
 * so callers skip the import entirely here and only load the module in a
 * development or release build.
 */
export function isExpoGoRuntime(input: {
  appOwnership?: string | null;
  executionEnvironment?: string | null;
}): boolean {
  return input.appOwnership === "expo" || input.executionEnvironment === "storeClient";
}

/** The `platform` value `POST /devices` accepts. */
export type DevicePlatform = "android" | "ios" | "web";

/** The `tokenProvider` value `POST /devices` accepts. */
export type PushTokenProvider = "fcm" | "apns";

/**
 * Which provider issued the token `getDevicePushTokenAsync` returned.
 *
 * Expo returns Android's FCM token and iOS's **native APNs** token. The server
 * reads an omitted provider as `fcm` on every platform, so an iOS token sent
 * without `apns` is filed as an FCM token and never delivered. An iPhone build
 * with Firebase does not come here: it registers Firebase's FCM token as `fcm`
 * (`fetchToken` in `store/push.ts`).
 */
export function pushTokenProvider(tokenType: string | null | undefined): PushTokenProvider {
  return tokenType === "ios" ? "apns" : "fcm";
}

/**
 * Map the runtime to the contract's platform value.
 *
 * The contract allows exactly `android`, `ios` and `web`; anything else is
 * `400 invalid_device_platform`. React Native reports `windows`/`macos` on
 * platforms this app does not ship to, so those are refused here rather than
 * being sent for the server to reject.
 */
export function devicePlatform(os: string = Platform.OS): DevicePlatform | null {
  if (os === "android" || os === "ios" || os === "web") return os;
  return null;
}

/**
 * The `data` map of an FCM message, as this app may read it.
 *
 * The keys are exactly `notificationId`, `type`, `orderId` and `at`, all
 * strings, and a key with no value is simply absent — a notification with no
 * order carries no `orderId`. The map is an allowlist on the server, so no
 * money or supplier-only field can appear here even if a future notification
 * record carries one. Nothing else in the payload is contractual, so nothing
 * else is read.
 */
export type PushData = {
  notificationId: string | null;
  type: string | null;
  orderId: string | null;
  at: string | null;
};

function readString(source: Record<string, unknown>, key: string): string | null {
  const value = source[key];
  // Contractually always a string. A number would still be meaningful, and a
  // payload that has drifted must not crash a lock-screen tap.
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number") return String(value);
  return null;
}

/** Read an FCM `data` map defensively. Never throws — a tap must always land. */
export function parsePushData(raw: unknown): PushData {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    notificationId: readString(source, "notificationId"),
    type: readString(source, "type"),
    orderId: readString(source, "orderId"),
    at: readString(source, "at"),
  };
}

/**
 * The key a tap is remembered by, so it opens its screen once.
 *
 * The server's `notificationId` when the push carries one: a cold-start replay
 * and the live listener can hand the same tap over under different native
 * identifiers. The native identifier otherwise (a local or older push).
 */
export function pushTapKey(identifier: string, data: PushData): string {
  return data.notificationId ? `notification:${data.notificationId}` : `response:${identifier}`;
}

/** The push type gridgo-api sends six to four weeks before a season window opens. */
export const SEASON_PUSH_TYPE = "season_window";

/** A rider wrote on a delivery. Opens that delivery's chat (`orderId`). */
export const DELIVERY_MESSAGE_PUSH_TYPE = "delivery_message";

/**
 * Operations wrote in a support thread. The push names no thread — `threadId`
 * is deliberately outside the data allowlist — so a tap reads it back from
 * `PATCH /notifications/:notificationId` before opening the thread.
 */
export const SUPPORT_MESSAGE_PUSH_TYPE = "support_message";

/**
 * Group order updates (`group_*`, gridgo-api `docs/GROUP_EXPRESS_API.md`). The
 * push carries no group, so a tap reads the Alert back for its `groupId`.
 */
export { isGroupNotification };

/** Where a group update opens: its group, which carries the shared tracking. */
export function groupNotificationRoute(notification: { type?: string | null; groupId?: string | null }): string | null {
  if (!isGroupNotification(notification.type) || !notification.groupId) return null;
  return `/express/group/${encodeURIComponent(notification.groupId)}`;
}

/** Organization pushes (gridgo-api `docs/ORGANIZATION_ACCOUNTS_API.md`). Name no job. */
const ORGANIZATION_PUSH_TYPES = new Set([
  "organization_officer_confirmation",
  "organization_officer_confirmed",
  "organization_notice",
]);

/**
 * Where a tapped notification opens. **App-specific** — the supplier and rider
 * apps map the same payload onto their own routes.
 *
 * "Tapping a notification opens the right screen, not just the app": an update
 * about a job opens that job. An update with no job behind it — or one whose
 * type this build has never heard of — opens the notification list, which is
 * the contract's own instruction for an unknown `type` and is always a screen
 * that can explain itself. The push carries no order state, so the order screen
 * fetches the order as it always does.
 */
export function pushTargetRoute(data: PushData): string {
  // A season heads-up names no job and no window (`season_window`, gridgo-api
  // `docs/SEASON_WINDOWS_API.md`). Home is where its banner lives.
  if (data.type === SEASON_PUSH_TYPE) return "/(tabs)/home";
  // The Play tester broadcast opens its own steps (gridgo-api `docs/PLAY_OPTIN_API.md`).
  if (data.type === PLAY_OPTIN_PUSH_TYPE) return PLAY_OPTIN_ROUTE;
  // The officer check and Operations' notices belong to the organization,
  // and its tab is where they are answered (gridgo-client#165).
  if (data.type && ORGANIZATION_PUSH_TYPES.has(data.type)) return "/(tabs)/organizations";
  // The officer answered, or a term ended: My orgs shows where it stands (#475).
  if (isMemberNotification(data.type)) return MY_ORGS_ROUTE;
  // Somebody asked to join or left, or GRIDGO set the partnership (#474).
  if (isOfficerMemberNotification(data.type)) return MEMBERS_ROUTE;
  const partnership = partnershipRoute(data.type);
  if (partnership) return partnership;
  // A sent-back application opens on the application, filled in (#187).
  if (isApplicationNotification(data.type)) return APPLICATION_ROUTE;
  // A voucher notice opens the wallet it is about (gridgo-api#204).
  if (opensVoucherWallet(data.type)) return VOUCHERS_ROUTE;
  // A message opens its conversation. The push names no support thread, so
  // until the tap reads it back (`usePushNotifications`) — and whenever it
  // cannot — Operations' messages open the chat history, never a guess at the
  // newest thread, which may be a different conversation.
  const chat = chatNotificationRoute(data);
  if (chat) return chat;
  // A group update names no group in the push; until the tap reads it back
  // (`usePushNotifications`) — and whenever it cannot — the inbox has it.
  if (isGroupNotification(data.type)) return "/(tabs)/notifications";
  // A quote notice names its quote only in the inbox row, never the push
  // (gridgo-api#226): the tap reads it back (`usePushNotifications`), and
  // until then — or whenever it cannot — opens My quotes.
  if (isQuoteNotification(data.type)) return QUOTES_ROUTE;
  if (!data.orderId) return "/(tabs)/notifications";
  // The post-order survey invitation opens that order's survey (report 81CA4493).
  if (isSurveyNotification(data.type)) return surveyRoute(data.orderId);
  // Opening the notice is the receipt being issued, so it prints (#229).
  if (data.type === "order_receipt_ready") return receiptNoticeHref(data.orderId);
  // The rider issued the acknowledgement receipt at the door (gridgo-rider#152).
  if (data.type === ACK_RECEIPT_NOTIFICATION_TYPE) return acknowledgementReceiptHref(data.orderId);
  return `/order/${data.orderId}`;
}

/** Price discussion notices that open the Express chat; the rest open the order (gridgo-api#529). */
export const PRICE_CHAT_NOTIFICATION_TYPES = ["express_price_discussion_started", "express_price_offer_sent"];

/** The exact support thread a chat notice opens, when it names one. */
export function supportThreadRoute(threadId: string | null | undefined): string | null {
  return isChatThreadId(threadId ?? undefined) ? `/chat/${threadId}` : null;
}

/**
 * Where an inbox row about a conversation opens, or null for any other row.
 *
 * The inbox list carries `threadId` (the push does not), so an Operations
 * message opens its own thread straight away.
 */
export function chatNotificationRoute(notification: {
  type?: string | null;
  orderId?: string | null;
  threadId?: string | null;
}): string | null {
  if (notification.type === SUPPORT_MESSAGE_PUSH_TYPE) {
    return supportThreadRoute(notification.threadId) ?? CHAT_LIST_ROUTE;
  }
  if (notification.type === DELIVERY_MESSAGE_PUSH_TYPE && notification.orderId) {
    return `${DELIVERY_CHAT_ROUTE}?orderId=${encodeURIComponent(notification.orderId)}`;
  }
  // The print shop or GRIDGO wrote in the order's masked conversation (#246), or an
  // Express shop wants to discuss the price or sent one (14BC3220): the chat opens.
  if (
    (notification.type === SHOP_CHAT_NOTIFICATION_TYPE || PRICE_CHAT_NOTIFICATION_TYPES.includes(notification.type ?? "")) &&
    notification.orderId
  ) {
    return `${SHOP_CHAT_ROUTE}?orderId=${encodeURIComponent(notification.orderId)}`;
  }
  return null;
}

/**
 * Permission as this app reasons about it.
 *
 * Android 13+ requires an explicit runtime prompt and a refusal is effectively
 * permanent — the OS stops offering the dialog, so `blocked` is a genuinely
 * different state from `undetermined` and needs different words and a different
 * button. `unknown` is before the first read, including web and Expo Go where
 * there is nothing to read.
 */
export type PushPermission = "unknown" | "undetermined" | "granted" | "blocked";

/**
 * Fold the module's permission response into that.
 *
 * `granted` is the only positive: iOS `provisional` and Android's implicit
 * pre-13 grant both arrive as granted. Denied-but-askable stays `undetermined`
 * because the dialog can still be shown; denied-and-not-askable is `blocked`
 * and only the system settings screen can change it.
 */
export function readPushPermission(response: {
  granted?: boolean;
  status?: string;
  canAskAgain?: boolean;
}): PushPermission {
  if (response.granted || response.status === "granted") return "granted";
  if (response.status === "undetermined") return "undetermined";
  return response.canAskAgain === false ? "blocked" : "undetermined";
}

/** What the enable card should do, if anything. */
export type PushOffer = "hidden" | "ask" | "settings" | "retry" | "sound";

/**
 * Whether to offer phone notifications, and how.
 *
 * `sound` is a granted, registered phone whose GRIDGO channel the person has
 * silenced (`pushChannelSilent`). Notifications still arrive, but a message
 * from a rider at the door makes no noise, so the card says so and opens the
 * channel's own settings — the only place that can be changed.
 *
 * The ask is never fired cold: this returns `ask` only so a **card** can be
 * drawn, and the OS dialog is raised from that card's button. A refusal on
 * Android 13+ cannot be taken back by the app, so once blocked the only honest
 * offer is a link to the phone's own settings — and it is still only an offer.
 * Granted or unsupported: nothing is shown, because there is nothing to gain
 * by showing it.
 *
 * `retry` is the exception to that silence. A phone that granted permission and
 * then failed to register is the worst state of the lot: it looks exactly like
 * a working one, and simply never rings. Nothing else in the app would ever say
 * so, so the card stays on screen and says it.
 *
 * **Signed out is an offer, not a silence.** A customer that installs GRIDGO
 * and does not sign in for a week still has to hear "there is a new version,
 * update your app", and on Android 13+ that is impossible unless the permission
 * has been asked for by then. So the door may ask. It may ask *only*: a
 * signed-out phone is never told it is blocked or that a registration failed,
 * because neither is something a person standing at a sign-in screen can act
 * on, and neither is about them yet.
 */
export function pushOffer(input: {
  supported: boolean;
  signedIn: boolean;
  permission: PushPermission;
  /** A permission ask or a registration call failed. */
  failed?: boolean;
  /** Android has silenced GRIDGO's notification channel. */
  silent?: boolean;
}): PushOffer {
  if (!input.supported) return "hidden";
  if (!input.signedIn) return input.permission === "undetermined" ? "ask" : "hidden";
  if (input.failed) return input.permission === "blocked" ? "settings" : "retry";
  if (input.permission === "granted") return input.silent ? "sound" : "hidden";
  if (input.permission === "unknown") return "hidden";
  return input.permission === "blocked" ? "settings" : "ask";
}

/**
 * One line saying what will arrive, plus the verb on the button.
 *
 * "Explain in one line what they will receive" — a person deciding on a prompt
 * they can only answer once deserves to know it is their own jobs and not
 * marketing. **App-specific**: the supplier and rider apps name their own work.
 */
export function pushOfferCopy(
  offer: Exclude<PushOffer, "hidden">,
  signedIn: boolean = true,
): {
  title: string;
  body: string;
  action: string;
} {
  if (offer === "ask" && !signedIn) {
    // The door. Promising job updates here would be a lie — GRIDGO has no idea
    // whose phone this is yet — so it promises only what an unclaimed phone
    // actually gets, and says the rest follows sign-in.
    return {
      title: "Get GRIDGO news on this phone",
      body: "Turn this on now and GRIDGO can tell this phone when there is a new version to install. Once you sign in, updates about your jobs come the same way.",
      action: "Turn on notifications",
    };
  }
  if (offer === "retry") {
    return {
      // Said only after a real attempt failed (`store/push.ts`). Framed as a
      // step left to finish, not a fault: permission is on, one tap remains.
      title: "Finish setting up notifications",
      body: "Notifications are allowed, but this phone has not finished connecting to GRIDGO, so nothing reaches it while the app is closed. Your updates still arrive in the app.",
      action: "Try again",
    };
  }
  if (offer === "sound") {
    return {
      title: "GRIDGO notifications are silent",
      body: "This phone shows them without a sound, so a message from your rider or GRIDGO Operations can go unnoticed. Turn the sound on for Order updates in your phone's settings.",
      action: "Open notification settings",
    };
  }
  if (offer === "settings") {
    return {
      title: "Notifications are off for GRIDGO",
      body: "Your phone is blocking them, so updates only appear while the app is open. Turn them on in your phone's settings.",
      action: "Open phone settings",
    };
  }
  return {
    title: "Get these on your phone",
    body: "We will notify this phone when your artwork is checked, your price is ready, a payment is confirmed, or your order is out for delivery — even with GRIDGO closed.",
    action: "Turn on notifications",
  };
}

/**
 * What a push should do when it lands while the app is open and in front of
 * the person.
 *
 * Nothing visible. The in-app list and its unread badge already carry every
 * notification — a push is the *same record*, and a banner over a screen that
 * is already showing it is the same thing announced twice. So the foreground
 * handler suppresses the banner, the tray entry, the sound and the badge, and
 * the arrival is spent refreshing the list instead. Backgrounded or closed,
 * this handler never runs and Android draws the server's own title and body.
 */
export const PUSH_FOREGROUND_BEHAVIOR = {
  shouldShowBanner: false,
  shouldShowList: false,
  shouldPlaySound: false,
  shouldSetBadge: false,
} as const;

/**
 * How long "Not now" on the explainer holds before it may be offered again.
 *
 * Seven days: long enough that a person who said no is not asked on every
 * launch, short enough that someone who meant "not this minute" hears about it
 * again while they still have a job on press. The card on Home stays in the
 * meantime, so the way back never depends on this.
 */
export const PUSH_EXPLAINER_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

/** Which explainer to draw, when one is due. */
export type PushExplainerMode = "ask" | "settings";

/**
 * How many orders the client has actually sent, for `hasOrders` below. A
 * draft is a form nobody submitted, so it is not the first order the
 * explainer waits for (review of UX finding C-25).
 */
export function sentOrderCount(orders: readonly { state?: string | null }[]): number {
  return orders.filter((order) => order.state !== "draft").length;
}

/**
 * Whether the notification explainer is due, and in which form.
 *
 * The explainer is the proactive half of the ask: a sheet drawn once a
 * signed-in client has landed, saying what will arrive before the OS dialog
 * can be raised. It is never the dialog itself — the dialog only follows a tap
 * on "Turn on notifications" inside it.
 *
 * - Signed in only. What it promises is updates about *your* jobs, which a
 *   phone nobody has signed in on cannot be told.
 * - `unknown` is not an answer yet, and `granted` needs nothing.
 * - `blocked` still gets the sheet, on the same clock, but it says the phone
 *   is blocking notifications and its button opens the phone's settings —
 *   the app cannot raise a dialog Android has stopped showing.
 * - At most once per `PUSH_EXPLAINER_INTERVAL_MS`. A stamp far in the future
 *   (the phone's clock was wound back) is treated as stale rather than
 *   silencing the offer until that date comes round again.
 */
export function pushExplainerDue(input: {
  supported: boolean;
  signedIn: boolean;
  permission: PushPermission;
  lastOfferedAt: number | null;
  now: number;
  /**
   * Whether the client has sent an order (UX review C-25). A first-time
   * client meets the tour or the guide instead: one interruption per
   * session, and the ask waits for the moment it has an obvious reason.
   * `null` is not known yet; leave it out where orders do not matter.
   */
  hasOrders?: boolean | null;
}): PushExplainerMode | null {
  if (!input.supported || !input.signedIn) return null;
  if (input.hasOrders === false || input.hasOrders === null) return null;
  if (input.permission !== "undetermined" && input.permission !== "blocked") return null;
  const last = input.lastOfferedAt;
  if (last != null) {
    const elapsed = input.now - last;
    const clockWoundBack = elapsed < -PUSH_EXPLAINER_INTERVAL_MS;
    if (elapsed < PUSH_EXPLAINER_INTERVAL_MS && !clockWoundBack) return null;
  }
  return input.permission === "blocked" ? "settings" : "ask";
}

/**
 * The explainer's words.
 *
 * `points` is what arrives, in the order a job meets them. The privacy line is
 * there because it is true and a person deciding once deserves it: the server
 * sends every order push as "GRIDGO update / Open GRIDGO for the latest
 * update", so no price, name or address ever reaches the lock screen.
 */
export const PUSH_EXPLAINER_COPY = {
  ask: {
    title: "Know when your job moves",
    body: "GRIDGO can tell this phone when something happens on your order, even while the app is closed.",
    action: "Turn on notifications",
  },
  settings: {
    title: "Notifications are off for GRIDGO",
    body: "Your phone is blocking them, so order updates only appear while the app is open. GRIDGO cannot ask again, so turn them on in your phone's settings.",
    action: "Open phone settings",
  },
  points: [
    { icon: "artwork", text: "Your artwork is checked, or needs a change" },
    { icon: "payment", text: "Your payment is confirmed" },
    { icon: "delivery", text: "Your order is out for delivery or ready to collect" },
    { icon: "reminder", text: "A reminder when a job is waiting on you" },
  ],
  privacy:
    "The notification itself only says there is an update. Prices, names and addresses stay in the app.",
  later: "Not now",
  footnote: "You can change this at any time in your phone's settings.",
} as const;

export type PushExplainerIcon = (typeof PUSH_EXPLAINER_COPY.points)[number]["icon"];
