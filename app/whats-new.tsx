import Constants from "expo-constants";
import { useEffect, useMemo } from "react";
import { Text, View } from "react-native";

import { ReleaseTimeline } from "@/components/ReleaseTimeline";
import { Screen } from "@/components/Screen";
import { SkeletonList } from "@/components/Skeleton";
import { Pressable } from "@/components/Pressable";
import {
  mergeHistory,
  readBundledHistory,
  WHATS_NEW_HISTORY_COPY,
} from "@/lib/whatsNewHistory";
import { useAppUpdate } from "@/store/appUpdate";
import { useWhatsNewHistory } from "@/store/whatsNewHistory";

/**
 * Settings > What's new: every release's notes, newest first, each labelled.
 *
 * The history this build shipped with (`extra.whatsNewHistory`) draws at once
 * and offline. Releases made after it are read from GitHub when the page opens
 * and join the list; when that read fails, one calm line says the list stops
 * at this version. See `lib/whatsNewHistory.ts`.
 */
export default function WhatsNewScreen() {
  const status = useWhatsNewHistory((s) => s.status);
  const online = useWhatsNewHistory((s) => s.online);
  const load = useWhatsNewHistory((s) => s.load);
  // Only a CI build has a version worth marking on the timeline.
  const installed = useAppUpdate((s) => s.installed);
  const installedVersion = installed?.versionName ?? null;

  const bundled = useMemo(
    () => readBundledHistory(Constants.expoConfig?.extra?.whatsNewHistory),
    [],
  );
  const releases = useMemo(() => mergeHistory(bundled, online), [bundled, online]);

  useEffect(() => {
    void load();
  }, [load]);

  const note =
    status === "offline"
      ? WHATS_NEW_HISTORY_COPY.offline
      : status === "unavailable"
        ? WHATS_NEW_HISTORY_COPY.unavailable
        : null;

  return (
    <Screen edges={["bottom"]}>
      <ReleaseTimeline
        releases={releases}
        installedVersion={installedVersion}
        header={note || installedVersion ? (
          <View className="gap-2 pt-2">
            {installedVersion ? (
              <Text className="text-caption text-text-secondary">
                {WHATS_NEW_HISTORY_COPY.intro(installedVersion)}
              </Text>
            ) : null}
            {note ? (
              <View className="flex-row flex-wrap items-center gap-x-2">
                <Text accessibilityLiveRegion="polite" className="min-w-32 flex-1 text-body text-text-secondary">
                  {note}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  className="gg-touch justify-center px-2"
                  onPress={() => void load()}
                  style={({ pressed }) => pressed ? { opacity: 0.7 } : undefined}
                >
                  <Text className="text-body font-bold text-text-primary">Try again</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}
        empty={status === "loading" || status === "idle" ? (
          <SkeletonList count={3} />
        ) : (
          <Text className="py-4 text-body text-text-secondary">{WHATS_NEW_HISTORY_COPY.empty}</Text>
        )}
      />
    </Screen>
  );
}
