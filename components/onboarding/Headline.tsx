import { Text, useWindowDimensions } from "react-native";

/**
 * The poster line under a scene. Sized to the phone and kept narrow, so it
 * breaks into two even lines instead of leaving one word behind. Android cuts
 * the tails off p, q and y when the lines sit closer than this.
 */
export function Headline({ children }: { children: string }) {
  const { width, fontScale } = useWindowDimensions();
  const size = width < 350 ? 32 : width < 380 ? 36 : 40;
  return (
    <Text
      accessibilityRole="header"
      maxFontSizeMultiplier={1.3}
      className="w-full self-center text-center font-bold text-text-primary"
      style={{ fontSize: size, lineHeight: size * 1.25, letterSpacing: -0.6, maxWidth: size * 7 * Math.min(fontScale, 1.3) }}
    >
      {children}
    </Text>
  );
}
