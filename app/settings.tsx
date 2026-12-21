import { useState } from "react";
import { AppearanceSheet, themeLabels } from "@/components/AppearanceSheet";
import { PrintSticker } from "@/components/PrintSticker";
import { router } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { Platform, ScrollView, Switch, Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";
import { Screen } from "@/components/Screen";

import { useThemeColors, useThemeName } from "@/hooks/useTheme";
import { APP_SOUND_COPY } from "@/lib/appSound";
import { previewUpdateChime } from "@/lib/updateChime";
import { WHATS_NEW_HISTORY_COPY } from "@/lib/whatsNewHistory";
import { useNotificationNudge } from "@/store/notificationNudge";
import { useThemeStore } from "@/store/theme";

export default function SettingsScreen() {
  const colors = useThemeColors();
  const scheme = useThemeName();
  const preference = useThemeStore(s => s.preference);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const muted = useNotificationNudge((s) => s.muted);
  const setMuted = useNotificationNudge((s) => s.setMuted);
  const toggleSound = () => {
    const next = !muted;
    setMuted(next);
    // Turning it on plays it once, so the client hears what they chose.
    if (!next) previewUpdateChime();
  };

  return (
    /* Bottom only — the stack header above has already cleared the status bar. */
    <Screen edges={["bottom"]}>
      <ScrollView overScrollMode="never" className="gg-screen">
        <View className="gg-page gap-6 pb-12 pt-4">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Appearance"
            accessibilityValue={{ text: themeLabels[preference] }}
            className="gg-card flex-row items-center gap-3"
            onPress={() => setAppearanceOpen(true)}
          >
            <PrintSticker name={scheme} size={30} />
            <View className="min-w-0 flex-1">
              <Text className="text-body-lg font-bold text-text-primary">Appearance</Text>
              <Text className="text-body text-text-secondary">
                {preference === "system" ? `System · ${themeLabels[scheme]}` : themeLabels[preference]}
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textSecondary} />
          </Pressable>
          <AppearanceSheet open={appearanceOpen} onClose={() => setAppearanceOpen(false)} />

          {/*
            Every in-app sound: the bell's chime (#230) and the receipt's
            print (#229). The whole row is the switch, so the
            target is the row and not a 51pt thumb at its edge; the Switch is
            drawn for its shape and takes no touch of its own.
          */}
          <Pressable
            onPress={toggleSound}
            accessibilityRole="switch"
            accessibilityLabel={APP_SOUND_COPY.label}
            accessibilityHint={APP_SOUND_COPY.caption}
            accessibilityState={{ checked: !muted }}
            aria-checked={!muted}
            className="gg-card gg-touch flex-row items-center gap-3"
            style={({ pressed }) =>
              pressed ? { backgroundColor: colors.surfaceVariant } : undefined
            }
          >
            <View className="flex-1 gap-1">
              <Text className="text-body-lg font-medium text-text-primary">
                {APP_SOUND_COPY.label}
              </Text>
              <Text className="text-body text-text-secondary">{APP_SOUND_COPY.caption}</Text>
            </View>
            <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
              {/*
                Ink on, muted grey off — the theme chips' monochrome, never a
                platform green. react-native-web colours an "on" thumb from
                its own `activeThumbColor` (teal by default) and ignores
                `thumbColor` there, so web is told the same colour by name.
              */}
              <Switch
                value={!muted}
                trackColor={{ false: colors.outline, true: colors.accent }}
                thumbColor={muted ? colors.textMuted : colors.accentOn}
                ios_backgroundColor={colors.outline}
                {...(Platform.OS === "web" ? ({ activeThumbColor: colors.accentOn } as object) : {})}
              />
            </View>
          </Pressable>

          <View className="gg-card-flush">
            <Pressable
              onPress={() => router.push("/whats-new")}
              accessibilityRole="button"
              accessibilityLabel={WHATS_NEW_HISTORY_COPY.settingsRow}
              accessibilityHint={WHATS_NEW_HISTORY_COPY.settingsHint}
              className="gg-touch min-h-11 flex-row items-center justify-between px-4 py-3"
              style={({ pressed }) =>
                pressed ? { backgroundColor: colors.surfaceVariant } : undefined
              }
            >
              <View className="mr-3 flex-1">
                <Text className="text-body-lg font-medium text-text-primary">
                  {WHATS_NEW_HISTORY_COPY.settingsRow}
                </Text>
                <Text className="text-caption text-text-muted">
                  {WHATS_NEW_HISTORY_COPY.settingsCaption}
                </Text>
              </View>
              <ChevronRight size={20} color={colors.textMuted} aria-hidden />
            </Pressable>
            <View className="gg-divider" />
            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/onboarding",
                  params: { returnTo: "settings" },
                })
              }
              accessibilityRole="button"
              accessibilityLabel="View onboarding"
              accessibilityHint="Opens the client introduction. Finish or skip returns here."
              className="gg-touch min-h-11 flex-row items-center justify-between px-4 py-3"
              style={({ pressed }) =>
                pressed ? { backgroundColor: colors.surfaceVariant } : undefined
              }
            >
              <Text className="mr-3 flex-1 text-body-lg font-medium text-text-primary">
                View onboarding
              </Text>
              <ChevronRight
                size={20}
                color={colors.textMuted}
                aria-hidden
              />
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}
