import { useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { useThemeColors } from "@/hooks/useTheme";
import { Screen } from "@/components/Screen";
import { QuickActionIcon } from "@/components/QuickActionIcon";
import { appInstallChannel } from "@/lib/buildDistribution";
import { installedClientBuild } from "@/lib/clientBuild";
import { openReleaseDestination, requiredUpdateUrls } from "@/lib/releasePush";
import { refreshDesignPreview, useDesignPreview } from "@/store/designPreview";

export function RequiredUpdate({ minimum }: { minimum: number }) {
  const colors = useThemeColors();
  const { checking, failed } = useDesignPreview();
  const [message, setMessage] = useState("");
  async function update() {
    const channel = appInstallChannel();
    const opened = channel && await openReleaseDestination(requiredUpdateUrls(channel), url => Linking.openURL(url));
    setMessage(opened ? "" : "Couldn’t open the update. Try again.");
  }

  return (
    <Screen backgroundColor={colors.actionYellow}>
      <ScrollView contentContainerClassName="grow px-4 py-6 gap-4">
        <View className="grow items-center justify-center gap-4">
          <QuickActionIcon name="start" size={110} disabled={false} />
          <Text accessibilityRole="header" className="text-center font-brand text-display text-action-yellow-on">
            Update GRIDGO to continue
          </Text>
          <Text className="text-center text-body-lg text-action-yellow-on">
            This version is too old for the new way to order. Your orders and files are safe.
          </Text>
          <View className="mt-3 w-full flex-row gap-3 rounded-card bg-surface p-4">
            <View className="flex-1">
              <Text className="text-caption text-text-secondary">On this phone</Text>
              <Text className="text-h3 text-text-primary">Build {installedClientBuild?.number}</Text>
            </View>
            <View className="flex-1">
              <Text className="text-caption text-text-secondary">Required</Text>
              <Text className="text-h3 text-text-primary">Build {minimum}</Text>
            </View>
          </View>
        </View>
        {message || failed ? (
          <Text accessibilityRole="alert" className="text-center text-body text-action-yellow-on">
            {message || "Couldn’t check for updates. Check your connection and try again."}
          </Text>
        ) : null}
        <Pressable accessibilityRole="button" className="gg-btn bg-action-yellow-on" onPress={update}>
          <Text className="font-bold text-body-lg text-white">Update now</Text>
        </Pressable>
        <Pressable accessibilityRole="button" className="gg-btn" disabled={checking} onPress={() => {
          setMessage("");
          void refreshDesignPreview();
        }}>
          <Text className="font-bold text-body-lg text-action-yellow-on">{checking ? "Checking…" : "Check again"}</Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}
