import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { AppState, Platform } from "react-native";

import { getScreenCaptureNative } from "@/lib/nativeModules";

/** Numbers each hold, so no two ever share a tag in the library's set. */
let holds = 0;
/**
 * Screens holding the iPhone app-switcher blur now. The blur is one switch for
 * the whole app and keeps no count of its own: without this, the first screen
 * to leave took it away from one still showing (review of #693, F2).
 */
let switcherHolds = 0;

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
 *
 * Each hold has a tag of its own (`member-card#3`). The library asks the phone
 * for protection only for a tag it does not hold yet, and drops a tag whose
 * request failed. With one shared tag, a late failure from an earlier visit
 * dropped the tag of the visit on screen, and a second request for the same
 * screen was never sent at all.
 */
export function usePreventScreenCaptureOnFocus(key: string): void {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === "web") return undefined;
      const screenCapture = getScreenCaptureNative();
      if (!screenCapture) return undefined;

      let tag = "";
      const hold = () => {
        const previous = tag;
        tag = `${key}#${++holds}`;
        void screenCapture.preventScreenCaptureAsync(tag).catch(() => {});
        // The new hold is asked for first: the old tag goes while another is held, so the
        // phone is never told to allow capture in between.
        if (previous) void screenCapture.allowScreenCaptureAsync(previous).catch(() => {});
      };
      hold();

      // Android can rebuild the window while this screen stays focused (the system reclaims
      // the activity, or "Don't keep activities"), and the new window has no FLAG_SECURE
      // (review of #693, F3). Ask again whenever the app returns. iOS keeps its window.
      const returned =
        Platform.OS === "android"
          ? AppState.addEventListener("change", (state) => {
              if (state === "active") hold();
            })
          : null;

      const protectAppSwitcher =
        Platform.OS === "ios" &&
        typeof screenCapture.enableAppSwitcherProtectionAsync === "function";
      if (protectAppSwitcher && ++switcherHolds === 1) {
        void screenCapture.enableAppSwitcherProtectionAsync(1).catch(() => {});
      }

      return () => {
        returned?.remove();
        void screenCapture.allowScreenCaptureAsync(tag).catch(() => {});
        if (
          protectAppSwitcher &&
          --switcherHolds === 0 &&
          typeof screenCapture.disableAppSwitcherProtectionAsync === "function"
        ) {
          void screenCapture.disableAppSwitcherProtectionAsync().catch(() => {});
        }
      };
    }, [key]),
  );
}
