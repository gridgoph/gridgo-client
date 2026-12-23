import { channel } from "expo-updates";
import { Platform } from "react-native";

import { parseAppDistribution, type AppDistribution } from "@/lib/appUpdate";
import { installChannelFor, type InstallChannel } from "@/lib/releasePush";

/**
 * The native Play channel survives an OTA bundle with a missing JS flag.
 * Preview builds share a channel, so they still need the build-time flag.
 */
export function buildDistribution(): AppDistribution {
  if (Platform.OS === "android" && channel === "production-play") return "play";
  return parseAppDistribution(process.env.EXPO_PUBLIC_APP_DISTRIBUTION);
}

/** How this install reached the phone, sent as `installChannel` on `POST /devices`. */
export function appInstallChannel(): InstallChannel | null {
  return installChannelFor(Platform.OS, buildDistribution());
}
