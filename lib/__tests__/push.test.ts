import {
  sentOrderCount,
  chatNotificationRoute,
  devicePlatform,
  isExpoGoRuntime,
  pushChannelSilent,
  pushTapKey,
  pushTokenProvider,
  parsePushData,
  PUSH_CHANNEL_ID,
  PUSH_EXPLAINER_COPY,
  PUSH_EXPLAINER_INTERVAL_MS,
  PUSH_FOREGROUND_BEHAVIOR,
  pushExplainerDue,
  pushOffer,
  pushOfferCopy,
  pushTargetRoute,
  readPushPermission,
} from "@/lib/push";

describe("the channel the server names", () => {
  it("is the server's own identifier", () => {
    // Not this app's to choose: the server sets `channel_id` on every message
    // and Android 8+ drops or downgrades one naming a channel that does not
    // exist. All three GRIDGO apps must use this exact string.
    expect(PUSH_CHANNEL_ID).toBe("gridgo_default");
  });
});

describe("chat pushes (gridgo-client#231)", () => {
  const THREAD = "0f8b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d";
  const push = (type: string, orderId: string | null = null) =>
    parsePushData({ notificationId: "n1", type, ...(orderId ? { orderId } : {}), at: "2026-10-14T02:00:00Z" });

  it("opens a rider's message in that delivery's chat", () => {
    expect(pushTargetRoute(push("delivery_message", "ord 7"))).toBe("/order/delivery-chat?orderId=ord%207");
  });

  it("opens a message from the print shop or GRIDGO in the order's masked conversation (#246)", () => {
    expect(pushTargetRoute(push("client_shop_chat_message", "ord 7"))).toBe("/order/shop-chat?orderId=ord%207");
    expect(chatNotificationRoute({ type: "client_shop_chat_message", orderId: "ord_1" })).toBe(
      "/order/shop-chat?orderId=ord_1",
    );
    // No order, no conversation to open: the inbox explains itself.
    expect(pushTargetRoute(push("client_shop_chat_message"))).toBe("/(tabs)/notifications");
  });

  it("opens an Operations message in chat history until its thread is read back", () => {
    // The push names no thread, and the newest thread may be another conversation.
    expect(pushTargetRoute(push("support_message"))).toBe("/chat");
    expect(pushTargetRoute(push("support_message", "ord_1"))).toBe("/chat");
  });

  it("opens the post-order survey invitation on that order's survey (report 81CA4493)", () => {
    expect(pushTargetRoute(push("order_survey_available", "ord_1"))).toBe("/order/survey?orderId=ord_1");
    // No order, no survey to open: the inbox explains itself.
    expect(pushTargetRoute(push("order_survey_available"))).toBe("/(tabs)/notifications");
  });

  it("sends a delivery message with no order to the inbox rather than an empty chat", () => {
    expect(pushTargetRoute(push("delivery_message"))).toBe("/(tabs)/notifications");
  });

  it("opens an inbox row about a conversation in that conversation", () => {
    expect(chatNotificationRoute({ type: "support_message", threadId: THREAD })).toBe(`/chat/${THREAD}`);
    expect(chatNotificationRoute({ type: "support_message", threadId: "not-a-thread" })).toBe("/chat");
    expect(chatNotificationRoute({ type: "support_message" })).toBe("/chat");
    expect(chatNotificationRoute({ type: "delivery_message", orderId: "ord_1" })).toBe(
      "/order/delivery-chat?orderId=ord_1",
    );
    expect(chatNotificationRoute({ type: "payment_confirmed", orderId: "ord_1" })).toBeNull();
  });

  it("remembers a tap by its notification, whatever native identifier carries it", () => {
    expect(pushTapKey("cold-launch", push("delivery_message", "o"))).toBe(
      pushTapKey("live-listener", push("delivery_message", "o")),
    );
    expect(pushTapKey("a", parsePushData({}))).not.toBe(pushTapKey("b", parsePushData({})));
  });
});

describe("the channel's sound", () => {
  it("is silent when the person turned it to Silent, blocked it, or took its sound away", () => {
    expect(pushChannelSilent({ importance: 4, sound: "default" })).toBe(true);
    expect(pushChannelSilent({ importance: 2, sound: "default" })).toBe(true);
    expect(pushChannelSilent({ importance: 6, sound: null })).toBe(true);
  });

  it("sounds at default importance or above with a sound, and assumes so when unread", () => {
    expect(pushChannelSilent({ importance: 6, sound: "default" })).toBe(false);
    expect(pushChannelSilent({ importance: 5, sound: "custom" })).toBe(false);
    expect(pushChannelSilent(null)).toBe(false);
  });
});

describe("pushTokenProvider", () => {
  it("files Expo's iOS token as native APNs and Android's as FCM", () => {
    expect(pushTokenProvider("ios")).toBe("apns");
    expect(pushTokenProvider("android")).toBe("fcm");
    expect(pushTokenProvider(undefined)).toBe("fcm");
  });
});

describe("isExpoGoRuntime", () => {
  it("treats Expo Go as a place that must never load the native module", () => {
    expect(isExpoGoRuntime({ appOwnership: "expo" })).toBe(true);
    expect(isExpoGoRuntime({ executionEnvironment: "storeClient" })).toBe(true);
  });

  it("leaves a real build free to talk to the module", () => {
    expect(isExpoGoRuntime({ appOwnership: null, executionEnvironment: "bare" })).toBe(false);
    expect(isExpoGoRuntime({ executionEnvironment: "standalone" })).toBe(false);
    expect(isExpoGoRuntime({})).toBe(false);
  });
});

describe("devicePlatform", () => {
  it("passes through the three the contract accepts", () => {
    expect(devicePlatform("android")).toBe("android");
    expect(devicePlatform("ios")).toBe("ios");
    expect(devicePlatform("web")).toBe("web");
  });

  it("refuses anything else rather than earning a 400", () => {
    expect(devicePlatform("windows")).toBeNull();
    expect(devicePlatform("macos")).toBeNull();
  });
});

describe("parsePushData", () => {
  it("reads the four contractual keys", () => {
    expect(
      parsePushData({
        notificationId: "ntf_9c1f3a",
        type: "supplier_assignment_final_price",
        orderId: "ord_demo_1",
        at: "2026-08-11T02:00:00.000Z",
      }),
    ).toEqual({
      notificationId: "ntf_9c1f3a",
      type: "supplier_assignment_final_price",
      orderId: "ord_demo_1",
      at: "2026-08-11T02:00:00.000Z",
    });
  });

  it("leaves an absent key null — a notification with no order carries no orderId", () => {
    expect(parsePushData({ notificationId: "ntf_1", type: "account_update" })).toEqual({
      notificationId: "ntf_1",
      type: "account_update",
      orderId: null,
      at: null,
    });
  });

  it("never throws on a payload that has drifted", () => {
    // A tap must always land somewhere. Whatever arrives, this returns a shape.
    for (const raw of [null, undefined, "", 7, [], { orderId: { id: 1 } }]) {
      expect(() => parsePushData(raw)).not.toThrow();
    }
    expect(parsePushData(null).orderId).toBeNull();
    expect(parsePushData({ orderId: { id: 1 } }).orderId).toBeNull();
  });

  it("treats a blank string as absent, not as an id", () => {
    expect(parsePushData({ orderId: "   " }).orderId).toBeNull();
  });
});

describe("pushTargetRoute", () => {
  it("opens the account application when Operations sends it back, from a cold start too", () => {
    expect(pushTargetRoute(parsePushData({ type: "approval_rejected", notificationId: "ntf_1" }))).toBe(
      "/business-apply",
    );
    expect(pushTargetRoute(parsePushData({ type: "client_application_document_requested" }))).toBe(
      "/business-apply",
    );
  });

  it("opens the job an update is about", () => {
    expect(pushTargetRoute(parsePushData({ orderId: "ord_demo_1" }))).toBe("/order/ord_demo_1");
  });

  it("opens the receipt, to print, when that is what the update is about", () => {
    expect(
      pushTargetRoute(parsePushData({ type: "order_receipt_ready", orderId: "ord_demo_1" })),
    ).toBe("/order/receipt?orderId=ord_demo_1&from=notice");
  });

  it("opens the delivery acknowledgement receipt the rider issued at the door", () => {
    expect(
      pushTargetRoute(parsePushData({ type: "acknowledgement_receipt_ready", orderId: "ord_demo_1" })),
    ).toBe("/order/acknowledgement-receipt?orderId=ord_demo_1");
  });

  it.each(["shop_recovery", "order_reschedule_requested", "order_reschedule_declined"])(
    "opens the job, where the decision lives, for %s",
    (type) => {
      expect(pushTargetRoute(parsePushData({ type, orderId: "ord_demo_1" }))).toBe("/order/ord_demo_1");
    },
  );

  // Hub reminders and the handover open the order, where the QR, the code
  // and the redelivery choice live (gridgo-api#124/#125).
  it.each(["hub_ready", "hub_unclaimed_reminder", "hub_unclaimed_warning", "order_ready_for_pickup"])(
    "opens the order with its claim code for %s",
    (type) => {
      expect(pushTargetRoute(parsePushData({ type, orderId: "ord_demo_1" }))).toBe("/order/ord_demo_1");
    },
  );

  it("opens the list when there is no job behind the update", () => {
    expect(pushTargetRoute(parsePushData({ type: "account_update" }))).toBe(
      "/(tabs)/notifications",
    );
  });

  it("opens the list for a type this build has never heard of", () => {
    // The contract's own instruction: treat an unknown type as "open the list".
    // Guessing a screen from a string added after this build shipped is how a
    // tap lands somewhere that cannot explain itself.
    expect(pushTargetRoute(parsePushData({ type: "invented_in_2027" }))).toBe(
      "/(tabs)/notifications",
    );
  });
});

describe("readPushPermission", () => {
  it("reads a grant", () => {
    expect(readPushPermission({ granted: true, status: "granted", canAskAgain: false })).toBe(
      "granted",
    );
  });

  it("reads a phone that has not been asked", () => {
    expect(readPushPermission({ granted: false, status: "undetermined", canAskAgain: true })).toBe(
      "undetermined",
    );
  });

  it("separates a refusal the app may re-ask from one it may not", () => {
    // The whole reason the state exists. On Android 13+ a refusal stops the OS
    // offering the dialog, so an app that keeps calling request() shows the
    // person nothing at all and looks broken.
    expect(readPushPermission({ granted: false, status: "denied", canAskAgain: true })).toBe(
      "undetermined",
    );
    expect(readPushPermission({ granted: false, status: "denied", canAskAgain: false })).toBe(
      "blocked",
    );
  });

  it("counts iOS provisional authorisation as granted", () => {
    expect(readPushPermission({ granted: true, status: "provisional" })).toBe("granted");
  });
});

describe("pushOffer", () => {
  const base = { supported: true, signedIn: true, permission: "undetermined" as const };

  it("offers the ask to a signed-in phone that has not been asked", () => {
    expect(pushOffer(base)).toBe("ask");
  });

  it("offers nothing once permission is granted", () => {
    expect(pushOffer({ ...base, permission: "granted" })).toBe("hidden");
  });

  it("sends a blocked phone to its own settings, which is the only thing that works", () => {
    expect(pushOffer({ ...base, permission: "blocked" })).toBe("settings");
  });

  it("offers nothing where push cannot work at all", () => {
    // Web has no service worker in this MVP; a card leading nowhere is worse
    // than no card.
    expect(pushOffer({ ...base, supported: false })).toBe("hidden");
    expect(pushOffer({ ...base, supported: false, signedIn: false })).toBe("hidden");
  });

  it("still asks at the door, because a customer that never signs in must be reachable", () => {
    // On Android 13+ the permission can only be asked while the app is open,
    // so a door that never asks is a phone GRIDGO can never tell to update.
    expect(pushOffer({ ...base, signedIn: false })).toBe("ask");
  });

  it("tells a signed-out phone nothing it cannot act on", () => {
    // "Notifications are blocked" and "registration failed" are both about an
    // account that does not exist yet, to somebody standing at a sign-in
    // screen. Neither earns space on the door.
    expect(pushOffer({ ...base, signedIn: false, permission: "blocked" })).toBe("hidden");
    expect(pushOffer({ ...base, signedIn: false, permission: "granted" })).toBe("hidden");
    expect(pushOffer({ ...base, signedIn: false, permission: "unknown" })).toBe("hidden");
    expect(pushOffer({ ...base, signedIn: false, failed: true })).toBe("ask");
  });

  it("keeps saying so when a granted phone failed to register", () => {
    // The worst state: it looks exactly like a working phone and simply never
    // rings. Nothing else in the app would ever mention it.
    expect(pushOffer({ ...base, permission: "granted", failed: true })).toBe("retry");
  });

  it("still sends a blocked phone to settings even when something failed", () => {
    expect(pushOffer({ ...base, permission: "blocked", failed: true })).toBe("settings");
  });

  it("offers nothing before the permission has been read", () => {
    // Expo Go and web never resolve one. Drawing an ask that cannot be
    // answered would be the app promising something it cannot do.
    expect(pushOffer({ ...base, permission: "unknown" })).toBe("hidden");
  });

  it("points a granted phone with a silenced channel at the channel's settings", () => {
    expect(pushOffer({ ...base, permission: "granted", silent: true })).toBe("sound");
    expect(pushOffer({ ...base, permission: "granted", silent: false })).toBe("hidden");
    // A failed registration says so first; a signed-out phone is never told.
    expect(pushOffer({ ...base, permission: "granted", silent: true, failed: true })).toBe("retry");
    expect(pushOffer({ ...base, signedIn: false, permission: "granted", silent: true })).toBe("hidden");
    expect(pushOfferCopy("sound").action).toMatch(/settings/i);
  });
});

describe("pushOfferCopy", () => {
  it("says in one line what will arrive, and never says it is marketing", () => {
    const copy = pushOfferCopy("ask");
    expect(copy.body).toMatch(/artwork|price|payment|delivery/i);
    expect(copy.action).toMatch(/turn on/i);
  });

  it("promises a signed-out phone only what an unclaimed phone actually gets", () => {
    // GRIDGO has no idea whose phone this is at the door, so promising job
    // updates there would be a lie. It promises the announcement, and says the
    // rest follows sign-in.
    const copy = pushOfferCopy("ask", false);
    expect(copy.body).toMatch(/new version/i);
    expect(copy.body).toMatch(/once you sign in/i);
    expect(copy.body).not.toMatch(/artwork is checked/i);
  });

  it("asks a blocked phone to open settings rather than promising a dialog", () => {
    expect(pushOfferCopy("settings").action).toMatch(/settings/i);
  });

  it("tells a phone that failed to register that the in-app list still works", () => {
    // Refusal and failure must both leave the app readable as working, because
    // it is: the list is the source of truth and push only supplements it.
    expect(pushOfferCopy("retry").body).toMatch(/still arrive in the app/i);
    // A step left to finish, with one tap — not a verdict on the phone.
    expect(pushOfferCopy("retry")).toMatchObject({ title: "Finish setting up notifications", action: "Try again" });
    expect(pushOfferCopy("settings").body).toMatch(/while the app is open/i);
  });
});

describe("the foreground behaviour", () => {
  it("shows nothing — the in-app list is already showing it", () => {
    // "Do not double-announce": a push is the same record the open list and its
    // unread badge already carry, so a banner over it announces it twice.
    expect(PUSH_FOREGROUND_BEHAVIOR).toEqual({
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: false,
      shouldSetBadge: false,
    });
  });
});

// Review of UX finding C-25: a draft is not a sent order.
describe("sentOrderCount", () => {
  it("counts sent orders and leaves drafts out", () => {
    expect(sentOrderCount([{ state: "draft" }, { state: "draft" }])).toBe(0);
    expect(sentOrderCount([{ state: "draft" }, { state: "needs_qa" }, { state: "completed" }])).toBe(2);
    expect(sentOrderCount([])).toBe(0);
  });
});

describe("pushExplainerDue", () => {
  const now = Date.parse("2026-09-25T09:00:00+08:00");
  const day = 24 * 60 * 60 * 1000;
  const base = {
    supported: true,
    signedIn: true,
    permission: "undetermined" as const,
    lastOfferedAt: null,
    now,
  };

  it("is due once a signed-in client has never been asked on this phone", () => {
    // The first landing after sign-in, and an existing client's first launch
    // of this build: neither has a stamp yet.
    expect(pushExplainerDue(base)).toBe("ask");
  });

  it("waits for a first order, and for Home to know (UX review C-25)", () => {
    expect(pushExplainerDue({ ...base, hasOrders: false })).toBeNull();
    expect(pushExplainerDue({ ...base, hasOrders: null })).toBeNull();
    expect(pushExplainerDue({ ...base, hasOrders: true })).toBe("ask");
    expect(pushExplainerDue({ ...base, permission: "blocked", hasOrders: false })).toBeNull();
  });

  it("holds for seven days after it was last offered", () => {
    expect(pushExplainerDue({ ...base, lastOfferedAt: now - 1 * day })).toBeNull();
    expect(pushExplainerDue({ ...base, lastOfferedAt: now - 7 * day + 1 })).toBeNull();
  });

  it("comes back once seven days have passed", () => {
    expect(PUSH_EXPLAINER_INTERVAL_MS).toBe(7 * day);
    expect(pushExplainerDue({ ...base, lastOfferedAt: now - 7 * day })).toBe("ask");
    expect(pushExplainerDue({ ...base, lastOfferedAt: now - 30 * day })).toBe("ask");
  });

  it("does not let a clock wound back silence it until that date comes round", () => {
    expect(pushExplainerDue({ ...base, lastOfferedAt: now + 2 * day })).toBeNull();
    expect(pushExplainerDue({ ...base, lastOfferedAt: now + 60 * day })).toBe("ask");
  });

  it("offers the phone's settings when Android will no longer ask", () => {
    expect(pushExplainerDue({ ...base, permission: "blocked" })).toBe("settings");
    expect(PUSH_EXPLAINER_COPY.settings.action).toBe("Open phone settings");
    expect(PUSH_EXPLAINER_COPY.settings.body).toMatch(/cannot ask again/);
  });

  it("asks nothing of a phone that already said yes, or has not answered yet", () => {
    expect(pushExplainerDue({ ...base, permission: "granted" })).toBeNull();
    expect(pushExplainerDue({ ...base, permission: "unknown" })).toBeNull();
  });

  it("is never drawn signed out, or where push does not exist", () => {
    expect(pushExplainerDue({ ...base, signedIn: false })).toBeNull();
    expect(pushExplainerDue({ ...base, supported: false })).toBeNull();
  });
});
