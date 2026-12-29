import { useState } from "react";
import { Linking, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { UpdateSupportConversation } from "@/components/SupportChatConversation";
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
  const [chatFor, setChatFor] = useState<string | null>(null);
  const account = useDesignPreview((s) => s.owner);
  async function update() {
    const channel = appInstallChannel();
    const opened = channel && await openReleaseDestination(requiredUpdateUrls(channel), url => Linking.openURL(url));
    setMessage(opened ? "" : "Couldn’t open the update. Try again.");
  }

  return (
    <Screen backgroundColor={colors.actionYellow}>
      <ScrollView contentContainerClassName="mx-auto w-full max-w-lg grow px-4 py-6 gap-4">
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
        <Pressable accessibilityRole="button" className="gg-btn" onPress={() => setChatFor(account)}>
          <Text className="font-bold text-body-lg text-action-yellow-on underline">Chat with GRIDGO</Text>
        </Pressable>
      </ScrollView>
      {account && chatFor === account && (
        <Modal key={account} animationType="slide" onRequestClose={() => setChatFor(null)}>
          <Screen edges={["top", "left", "right"]}>
            <Pressable accessibilityRole="button" className="min-h-12 justify-center px-4" onPress={() => setChatFor(null)}>
              <Text className="text-body-lg font-bold text-text-primary">Back to update</Text>
            </Pressable>
            <UpdateSupportConversation />
          </Screen>
        </Modal>
      )}
    </Screen>
  );
}
