import { ChevronRight } from "lucide-react-native";
import type { ReactNode } from "react";
import { Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { useThemeColors } from "@/hooks/useTheme";

export function OrderHelpRow({ icon, title, detail, accessibilityLabel, onPress, unread }: {
  icon: ReactNode;
  title: string;
  detail: string;
  accessibilityLabel?: string;
  onPress: () => void;
  unread?: boolean;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={detail}
      className="gg-touch flex-row items-center gap-3 px-4 py-3.5"
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      {icon}
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-body font-bold text-text-primary">{title}</Text>
        <Text className={unread ? "text-caption font-bold text-text-primary" : "text-caption text-text-secondary"}>
          {detail}
        </Text>
      </View>
      {unread ? <View className="h-2 w-2 rounded-pill" style={{ backgroundColor: colors.info }} /> : null}
      <ChevronRight size={18} color={colors.textSecondary} aria-hidden />
    </Pressable>
  );
}
