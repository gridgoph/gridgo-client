import { useState } from "react";
import { AppearanceSheet, themeLabels } from "@/components/AppearanceSheet";
import { PrintSticker } from "@/components/PrintSticker";
import { router } from "expo-router";
import { DestinationRow, RowGroup } from "@/components/AccountRows";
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
  const appearance = preference === "system" ? `System · ${themeLabels[scheme]}` : themeLabels[preference];
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  // The knob is wider than its track: in Dark, `accentOn` is black on a near-black card.
  const onThumb = scheme === "dark" ? colors.actionYellow : colors.accentOn;
  const onTrack = scheme === "dark" ? colors.actionYellowRule : colors.accent;
  const muted = useNotificationNudge((s) => s.muted);
  const setMuted = useNotificationNudge((s) => s.setMuted);
  const changeSound = (enabled: boolean) => {
    if (useNotificationNudge.getState().muted === !enabled) return;
    setMuted(!enabled);
    if (enabled) previewUpdateChime();
  };

  return (
    /* Bottom only — the stack header above has already cleared the status bar. */
    <Screen edges={["bottom"]}>
      <ScrollView overScrollMode="never" className="gg-screen">
        <View className="gg-page gap-4 pb-12 pt-4">
          <RowGroup label="Preferences">
            <DestinationRow
              leading={<PrintSticker name={scheme} size={30} />}
              title="Appearance"
              detail={appearance}
              value={appearance}
              onPress={() => setAppearanceOpen(true)}
            />
            <Pressable
              onPress={() => changeSound(muted)}
              accessible={false}
              importantForAccessibility="no"
              className="gg-touch flex-row items-center gap-3 py-3"
              style={({ pressed }) => pressed ? { opacity: 0.7 } : undefined}
            >
              <PrintSticker name="sound" size={30} />
              <View className="min-w-0 flex-1 gap-0.5">
                <View className="flex-row items-center gap-2">
                  <Text aria-hidden className="min-w-0 flex-1 text-body-lg font-bold text-text-primary">
                    {APP_SOUND_COPY.label}
                  </Text>
                  {/* Keep native toggle gestures and a single accessible switch. */}
                  <Switch
                    accessible
                    accessibilityLabel={APP_SOUND_COPY.label}
                    accessibilityHint={APP_SOUND_COPY.caption}
                    accessibilityState={{ checked: !muted }}
                    onValueChange={changeSound}
                    value={!muted}
                    trackColor={{ false: colors.outline, true: onTrack }}
                    thumbColor={muted ? colors.textMuted : onThumb}
                    ios_backgroundColor={colors.outline}
                    {...(Platform.OS === "web" ? { activeThumbColor: onThumb } : {})}
                  />
                </View>
                <Text aria-hidden className="text-caption text-text-secondary">{APP_SOUND_COPY.caption}</Text>
              </View>
            </Pressable>
          </RowGroup>
          <RowGroup label="About">
            <DestinationRow
              leading={<PrintSticker name="booklet" size={30} />}
              title={WHATS_NEW_HISTORY_COPY.settingsRow}
              detail={WHATS_NEW_HISTORY_COPY.settingsCaption}
              hint={WHATS_NEW_HISTORY_COPY.settingsHint}
              onPress={() => router.push("/whats-new")}
            />
            <DestinationRow
              leading={<PrintSticker name="tour" size={30} />}
              title="Replay introduction"
              hint="Finish or skip to return to Settings."
              onPress={() => router.push({ pathname: "/onboarding", params: { returnTo: "settings" } })}
            />
          </RowGroup>
        </View>
        <AppearanceSheet open={appearanceOpen} onClose={() => setAppearanceOpen(false)} />
      </ScrollView>
    </Screen>
  );
}
