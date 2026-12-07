import { Platform, type ScrollViewProps } from "react-native";

/**
 * How a scroll that holds fields dismisses the keyboard. A drag dismisses on
 * Android; on iOS the keyboard follows the finger. On web, react-native-web
 * calls every scroll end a drag and blurs the focused field, so a field the
 * browser scrolled into view lost focus after its first letter (gg-e2e-dev-run-e
 * C8). A browser has no soft keyboard to dismiss.
 */
export function keyboardDismissModeFor(os: string): NonNullable<ScrollViewProps["keyboardDismissMode"]> {
  if (os === "ios") return "interactive";
  if (os === "android") return "on-drag";
  return "none";
}

export const KEYBOARD_DISMISS_MODE = keyboardDismissModeFor(Platform.OS);
