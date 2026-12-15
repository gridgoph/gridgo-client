import gcashQr from "@/assets/payment/gcash-qr.jpg";
import type { OnboardingArt } from "@/data/onboarding";

export type QuestStageKey = 0 | 1 | 2 | 3 | 4 | 5;
export type QuestWalkerKey = "w1" | "w2" | "w3" | "w4" | "w5";

/**
 * Raster images, required in one place.
 *
 * Screens and components take `images.*` from here — they do not `require`
 * an asset themselves. Metro wants a static `require` of a string literal,
 * so each file is named here, not discovered.
 *
 * `gcashQr` is GRIDGO's bundled receiving QR — the InstaPay plate a client
 * scans to pay up front. Checkout prefers `paymentQr.imageUrl` from settings
 * when Operations has uploaded a replacement; this JPEG is the fallback so
 * the sheet is never a blank plate.
 */
export const images = {
  gcashQr,
  emptyCheckout: {
    light: require("../assets/illustrations/checkout-day.webp") as number,
    dark: require("../assets/illustrations/checkout-night.webp") as number,
  },
  onboarding: {
    order: require("../assets/images/onboarding/first-onboarding.png"),
    approve: require("../assets/images/onboarding/second-onboarding.png"),
    track: require("../assets/images/onboarding/third-onboarding.png"),
  } satisfies Record<OnboardingArt, number>,
  /** Xeno's Printshop Builder (client#571); crops in `assets/images/quest/README.md`. */
  quest: {
    stages: {
      0: require("../assets/images/quest/stage0.png"),
      1: require("../assets/images/quest/stage1.png"),
      2: require("../assets/images/quest/stage2.png"),
      3: require("../assets/images/quest/stage3.png"),
      4: require("../assets/images/quest/stage4.png"),
      5: require("../assets/images/quest/stage5.png"),
    } satisfies Record<QuestStageKey, number>,
    xeno: require("../assets/images/quest/xeno.png") as number,
    xenoCrown: require("../assets/images/quest/xeno-crown.png") as number,
    jeepney: require("../assets/images/quest/jeepney.png") as number,
    tricycle: require("../assets/images/quest/tricycle.png") as number,
    walkers: {
      w1: require("../assets/images/quest/w1.png"),
      w2: require("../assets/images/quest/w2.png"),
      w3: require("../assets/images/quest/w3.png"),
      w4: require("../assets/images/quest/w4.png"),
      w5: require("../assets/images/quest/w5.png"),
    } satisfies Record<QuestWalkerKey, number>,
    trophy: require("../assets/images/quest/trophy.png") as number,
    friend: require("../assets/images/quest/friend.png") as number,
  },
};
