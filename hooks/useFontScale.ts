import { Platform, useWindowDimensions } from "react-native";

/**
 * Effective text scale factor. Native iOS and Android report the OS text scale
 * through `useWindowDimensions().fontScale`. React Native Web always reports
 * `1`, so on web we also respect the document root font size (default 16px)
 * when a user or test enlarges browser text.
 */
export function useFontScale(): number {
  const { fontScale } = useWindowDimensions();
  if (Platform.OS === "web" && typeof document !== "undefined" && typeof getComputedStyle === "function") {
    const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
    if (Number.isFinite(rootPx) && rootPx > 0) {
      return Math.max(fontScale, rootPx / 16);
    }
  }
  return fontScale;
}
