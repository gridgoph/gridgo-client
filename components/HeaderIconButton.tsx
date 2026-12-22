import { PrintSticker } from "@/components/PrintSticker";
import { TabSticker } from "@/components/TabSticker";
import { Pressable, Text, View } from "react-native";

import { BellSwing } from "@/components/BellSwing";
import { fontFamily } from "@/constants/fonts";
import { useFontScale } from "@/hooks/useFontScale";
import { useThemeColors } from "@/hooks/useTheme";

type Props = {
  icon: "bag" | "notifications" | "light" | "dark";
  /** The control's whole name — the glyph is decorative and hidden from AT. */
  accessibilityLabel: string;
  onPress: () => void;
  /** Optional tally. Omit it entirely rather than passing 0 for "no count". */
  count?: number;
  /** Swing the glyph on each new update — the notification bell only (#230). */
  swing?: boolean;
};

const GLYPH = 30;
const BADGE_MAX_SCALE = 1.25;
const RING = 2;

/** Keep all header controls at 44pt. The count stays still when the bell swings. */
export function HeaderIconButton({ icon, accessibilityLabel, onPress, count, swing }: Props) {
  const colors = useThemeColors();
  const badge = count ?? 0;
  // Leave room for both characters at increased text sizes.
  const scale = Math.min(BADGE_MAX_SCALE, Math.max(1, useFontScale()));
  const height = Math.ceil(12 * scale) + 7;
  const wide = badge > 9;
  const label = wide ? "9+" : String(badge);
  const glyph = icon === "notifications" ? (
    <TabSticker name={icon} focused={false} size={GLYPH} />
  ) : (
    <PrintSticker name={icon} size={GLYPH} />
  );

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      className="h-11 w-11 items-center justify-center"
    >
      {({ pressed }) => (
        <>
          {pressed ? (
            <View pointerEvents="none" className="gg-pressed absolute inset-0 rounded-pill" />
          ) : null}
          <View style={{ width: GLYPH, height: GLYPH }}>
            {swing ? (
              <BellSwing size={GLYPH}>{glyph}</BellSwing>
            ) : (
              glyph
            )}
            {badge > 0 ? (
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  bottom: 15,
                  right: -7,
                  width: wide ? Math.ceil(18 * scale) + 8 : height,
                  height,
                  borderRadius: height / 2,
                  backgroundColor: colors.error,
                  borderWidth: RING,
                  borderColor: colors.canvas,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={BADGE_MAX_SCALE}
                  style={{
                    color: colors.accentOn,
                    fontFamily: fontFamily.bold,
                    fontSize: 12,
                    lineHeight: 12,
                    letterSpacing: -0.2,
                    includeFontPadding: false,
                    textAlign: "center",
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {label}
                </Text>
              </View>
            ) : null}
          </View>
        </>
      )}
    </Pressable>
  );
}
