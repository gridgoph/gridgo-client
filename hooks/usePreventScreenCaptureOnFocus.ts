import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Platform } from "react-native";

import { getScreenCaptureNative } from "@/lib/nativeModules";

/**
 * Prevents screen capture while the calling screen is focused and lifts the
 * protection as soon as the screen loses focus or unmounts.
 *
 * - Android: sets `FLAG_SECURE`, which blanks the recent-apps thumbnail and
 *   blocks screenshots and screen recordings.
 * - iOS: blocks screenshots (`SecureWindowCanvas`) and recordings via
 *   `preventScreenCaptureAsync`, and blurs the app-switcher preview via
 *   `enableAppSwitcherProtectionAsync`.
 * - Web or a native binary predating `expo-screen-capture`: no-op.
 */
export function usePreventScreenCaptureOnFocus(key: string): void {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === "web") return undefined;
      const screenCapture = getScreenCaptureNative();
      if (!screenCapture) return undefined;

      void screenCapture.preventScreenCaptureAsync(key).catch(() => {});
      const protectAppSwitcher =
        Platform.OS === "ios" &&
        typeof screenCapture.enableAppSwitcherProtectionAsync === "function";
      if (protectAppSwitcher) {
        void screenCapture.enableAppSwitcherProtectionAsync(1).catch(() => {});
      }

      return () => {
        void screenCapture.allowScreenCaptureAsync(key).catch(() => {});
        if (
          protectAppSwitcher &&
          typeof screenCapture.disableAppSwitcherProtectionAsync === "function"
        ) {
          void screenCapture.disableAppSwitcherProtectionAsync().catch(() => {});
        }
      };
    }, [key]),
  );
}
