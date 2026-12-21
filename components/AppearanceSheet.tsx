import { Check, X } from "lucide-react-native";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import { Pressable } from "@/components/Pressable";
import { Sheet } from "@/components/Sheet";
import { colors } from "@/constants/theme";
import { useFontScale } from "@/hooks/useFontScale";
import { useThemeColors } from "@/hooks/useTheme";
import { useSession } from "@/store/session";
import { useThemeStore } from "@/store/theme";

const themes = ["light", "dark", "system"] as const;
export const themeLabels = { light: "Light", dark: "Dark", system: "System" } as const;

// Two inks for the same landscape. The system print joins half of each
// illustration so both the sun and crescent remain visible at small sizes.
function Landscape({ night, split }: { night: boolean; split: boolean }) {
  return (
    <Svg width={split ? "50%" : "100%"} height="100%" viewBox={split ? (night ? "50 0 50 60" : "0 0 50 60") : "0 0 100 60"}
      preserveAspectRatio="none" aria-hidden pointerEvents="none">
      <Rect width={100} height={60} fill={night ? "#182541" : "#BDE6F6"} />
      {night ? (
        <>
          <Path d="M76 7a11 11 0 1 0 12 14A12 12 0 0 1 76 7" fill="#FFEDAA" />
          <Path d="m60 9 1.2 3.8L65 14l-3.8 1.2L60 19l-1.2-3.8L55 14l3.8-1.2ZM91 5l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" fill="#FFF8DF" />
          <Circle cx={34} cy={10} r={1.5} fill="white" />
          <Circle cx={14} cy={18} r={1} fill="white" />
        </>
      ) : (
        <>
          <Circle cx={24} cy={17} r={11} fill="#FFBD36" />
          <Path d="M57 17q1-6 7-5 6-10 14 0 6-1 8 5Z" fill="white" />
        </>
      )}
      <Path d="M0 36 19 23l10 5 15-11 23 16 16-8 17 10v25H0Z" fill={night ? "#415783" : "#80BFC2"} />
      <Path d="m34 25 10-8 11 8-9-3-4 2-2-2Z" fill={night ? "#B2C3DD" : "#F8FFFF"} />
      <Path d="M0 28q22-3 46 11 24-12 54-9v30H0Z" fill={night ? "#274862" : "#439D90"} />
      <Path d="M0 45Q55 34 100 45V60H0Z" fill={night ? "#163346" : "#95CF88"} />
      <Path d="M48 39C82 47 32 47 62 60H38c-18-12 41-13 10-21Z" fill={night ? "#FFCE6B" : "#FFF1AD"} />
    </Svg>
  );
}

export function AppearanceSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const palette = useThemeColors();
  const preference = useThemeStore(s => s.preference);
  const choose = useThemeStore(s => s.choose);
  const userId = useSession(s => s.user?.id ?? null);
  const { width } = useWindowDimensions();
  const fontScale = useFontScale();
  const stacked = width < 320 || fontScale > 1.35;

  return (
    <Sheet title="Appearance" open={open} onClose={onClose} header="grabber" maxHeightRatio={0.9}>
      <ScrollView bounces={false} contentContainerClassName="w-full max-w-xl self-center gap-3 px-4 pb-4">
        <View className="flex-row items-center gap-2">
          <Text accessibilityRole="header" className="min-w-0 flex-1 text-h2 text-text-primary">Appearance</Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close"
            className="gg-touch items-center justify-center">
            <View className="h-8 w-8 items-center justify-center rounded-pill bg-surface-variant">
              <X color={palette.textPrimary} size={18} />
            </View>
          </Pressable>
        </View>
        <Text className="text-body text-text-secondary">Choose a look for GRIDGO or follow your phone’s settings.</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="Theme" className={stacked ? "gap-2" : "flex-row gap-2"}>
          {themes.map(theme => {
            const selected = preference === theme;
            return (
              <Pressable
                key={theme}
                accessibilityRole="radio"
                accessibilityLabel={themeLabels[theme] + " theme"}
                accessibilityState={{ checked: selected, selected }}
                onPress={() => {
                  void choose(theme, userId);
                  onClose();
                }}
                className={`rounded-card border-2 p-1.5 ${stacked ? "flex-row items-center gap-3" : "min-w-0 flex-1"} ${selected ? "border-action-yellow bg-action-yellow-soft" : "border-outline bg-surface"}`}
                style={({ pressed }) => pressed ? { opacity: 0.7 } : undefined}
              >
                <View className={`flex-row overflow-hidden rounded-field ${stacked ? "w-20" : "w-full"}`} style={{ aspectRatio: 5 / 3 }}>
                  {theme !== "dark" && <Landscape night={false} split={theme === "system"} />}
                  {theme !== "light" && <Landscape night split={theme === "system"} />}
                  {selected && (
                    <View className="absolute bottom-1 right-1 h-5 w-5 items-center justify-center rounded-pill bg-action-yellow">
                      <Check size={14} strokeWidth={3} color={colors.light.actionYellowOn} />
                    </View>
                  )}
                </View>
                <Text className={`text-body-lg font-bold text-text-primary ${stacked ? "flex-1" : "pt-1 text-center"}`}>
                  {themeLabels[theme]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </Sheet>
  );
}
