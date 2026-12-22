import type { ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";

import { PrintSticker } from "@/components/PrintSticker";
import { Screen } from "@/components/Screen";
import { SecondaryButton } from "@/components/SecondaryButton";

/** Keep a useful next step in reach even for an expired link at large type. */
export function GroupNotice({
  header, icon = "members", title, body, action, onPress,
}: {
  header?: ReactNode;
  icon?: "members" | "invite" | "clock";
  title: string;
  body: string;
  action: string;
  onPress: () => void;
}) {
  return (
    <Screen edges={["bottom"]}>
      {header}
      <ScrollView contentContainerClassName="gg-page gap-5 pb-8 pt-10">
        <View className="items-center gap-3 px-2" accessibilityLiveRegion="polite">
          <PrintSticker name={icon} size={54} />
          <Text className="text-center text-h3 font-bold text-text-primary" accessibilityRole="header">{title}</Text>
          <Text className="text-center text-body text-text-secondary">{body}</Text>
        </View>
        <SecondaryButton label={action} onPress={onPress} />
      </ScrollView>
    </Screen>
  );
}
