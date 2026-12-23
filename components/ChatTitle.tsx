import { ChevronDown } from "lucide-react-native";
import { Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { QuickActionIcon } from "@/components/QuickActionIcon";
import { useThemeColors } from "@/hooks/useTheme";

/** One title in the stack header, leaving the entire screen to the conversation. */
export function ChatTitle({ icon, name, status, onDetails, expanded }: {
  icon: "chat" | "track" | "start";
  name: string;
  status?: string;
  onDetails?: () => void;
  expanded?: boolean;
}) {
  const colors = useThemeColors();
  const content = (
    <>
      <QuickActionIcon name={icon} disabled={false} size={34} />
      <View className="min-w-0 shrink">
        <Text className="text-body-lg font-bold text-text-primary" numberOfLines={1}>{name}</Text>
        {status ? <Text className="text-caption text-text-secondary" numberOfLines={1}>{status}</Text> : null}
      </View>
    </>
  );
  if (!onDetails) return <View className="flex-row items-center gap-2">{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={expanded ? "Close conversation details" : `${name}, conversation details`}
      accessibilityState={{ expanded }}
      onPress={onDetails}
      className="gg-touch flex-row items-center gap-2 pr-2"
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      {content}
      <ChevronDown size={18} color={colors.textSecondary} aria-hidden style={{ transform: [{ rotate: expanded ? "180deg" : "0deg" }] }} />
    </Pressable>
  );
}
