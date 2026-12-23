import { ChevronRight } from "lucide-react-native";
import { Children, isValidElement, type ReactNode } from "react";
import { Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { useThemeColors } from "@/hooks/useTheme";

/** Keep optional destinations in one list, with dividers only between visible rows. */
export function RowGroup({ label, children }: { label: string; children: ReactNode }) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View className="gg-card-flush px-3.5" testID={`account-group-${label}`}>
      {rows.map((row, index) => (
        <View key={row.key ?? index} className={index > 0 ? "border-t border-outline-subtle" : undefined}>
          {row}
        </View>
      ))}
    </View>
  );
}

export function DestinationRow({
  title,
  detail,
  onPress,
  leading,
  label,
  badge,
  hint,
  value,
  previewLines,
}: {
  leading?: ReactNode;
  title: string;
  label?: string;
  badge?: string;
  detail?: string;
  hint?: string;
  value?: string;
  /** Summary only. The destination still shows the complete user-supplied text. */
  previewLines?: number;
  onPress: () => void;
}) {
  const colors = useThemeColors();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityValue={value ? { text: value } : undefined}
      accessibilityHint={hint ?? (value ? undefined : detail)}
      className="gg-touch flex-row items-center gap-3 py-3"
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      {leading}
      <View className="min-w-0 flex-1 gap-0.5">
        <Text numberOfLines={previewLines} className="text-body-lg font-bold text-text-primary">{title}</Text>
        {badge ? (
          <Text className="my-0.5 self-start rounded-field bg-action-yellow-soft px-2 py-0.5 text-caption font-bold text-text-primary">
            {badge}
          </Text>
        ) : null}
        {detail ? <Text numberOfLines={previewLines} className="text-caption text-text-secondary">{detail}</Text> : null}
      </View>
      <ChevronRight
        size={20}
        color={colors.textMuted}
        aria-hidden
      />
    </Pressable>
  );
}
