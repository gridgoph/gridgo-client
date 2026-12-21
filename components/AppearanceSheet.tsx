import { Check, X } from "lucide-react-native";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { AppearancePreview } from "@/components/icons/AppearancePreview";

import { Pressable } from "@/components/Pressable";
import { Sheet } from "@/components/Sheet";
import { colors } from "@/constants/theme";
import { useFontScale } from "@/hooks/useFontScale";
import { useThemeColors } from "@/hooks/useTheme";
import { useSession } from "@/store/session";
import { useThemeStore } from "@/store/theme";

const themes = ["light", "dark", "system"] as const;
export const themeLabels = { light: "Light", dark: "Dark", system: "System" } as const;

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
      <ScrollView overScrollMode="never" bounces={false} contentContainerClassName="w-full max-w-xl self-center gap-3 px-4 pb-4">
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
                  <AppearancePreview theme={theme} />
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
