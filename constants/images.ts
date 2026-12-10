import type { ImageSourcePropType } from "react-native";

import gcashQr from "@/assets/payment/gcash-qr.jpg";
import type { OnboardingArt } from "@/data/onboarding";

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
export type QuestStageKey = 0 | 1 | 2 | 3 | 4 | 5;
export type QuestWalkerKey = "w1" | "w2" | "w3" | "w4" | "w5";

export const images = {
  gcashQr,
  onboarding: {
    order: require("../assets/images/onboarding/first-onboarding.png"),
    approve: require("../assets/images/onboarding/second-onboarding.png"),
    track: require("../assets/images/onboarding/third-onboarding.png"),
  } satisfies Record<OnboardingArt, number>,
  /**
   * Xeno's Printshop Builder (client#571). Currently exact-size placeholders
   * awaiting the report 8042EA98 pixel-art crops / separate files — see
   * `assets/images/quest/README.md`.
   */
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

export function onboardingImage(name: OnboardingArt): ImageSourcePropType {
  return images.onboarding[name];
}

export function questStageImage(stage: QuestStageKey): ImageSourcePropType {
  return images.quest.stages[stage];
}
