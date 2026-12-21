import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";

/**
 * True when a native screen reader (TalkBack or VoiceOver) is active.
 *
 * Native only: react-native-web answers `true` on every browser, which would
 * treat every web session as a screen reader.
 */
export function useScreenReader(): boolean {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (Platform.OS === "web") return;
    let alive = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then((value) => {
        if (alive) setEnabled(value);
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener("screenReaderChanged", setEnabled);
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);

  return enabled;
}
