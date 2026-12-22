import { ChevronRight } from "lucide-react-native";
import { Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";

import { useThemeColors } from "@/hooks/useTheme";
import { priorityLabel, type PriorityRanking } from "@/lib/priorities";

type Props = {
  ranking: PriorityRanking | null;
  onChange: () => void;
};

/** Re-ranking changes this job unless the client also saves their usual order. */
export function MatchRankingRow({ ranking, onChange }: Props) {
  const colors = useThemeColors();

  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap items-center justify-between gap-x-2">
        <Text className="text-body-lg font-bold text-text-primary">Your priorities</Text>
        <Pressable
          onPress={onChange}
          accessibilityRole="button"
          accessibilityLabel="Change what GRIDGO matches on"
          className="gg-touch flex-row items-center gap-1"
          style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
        >
          <Text className="text-button text-text-primary">Change</Text>
          <ChevronRight
            size={16}
            color={colors.textPrimary}
            strokeWidth={2.5}
            aria-hidden
          />
        </Pressable>
      </View>

      {ranking ? (
        <View className="flex-row flex-wrap gap-2">
          {ranking.map((priority, index) => (
            <View
              key={priority}
              className="gg-chip bg-surface"
              accessibilityRole="text"
              accessibilityLabel={`${index + 1}: ${priorityLabel(priority)}`}
            >
              <Text className="text-caption text-text-muted">{index + 1}</Text>
              <Text className="text-caption font-medium text-text-primary">
                {priorityLabel(priority)}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text className="text-caption text-text-secondary">
          You have not told GRIDGO what to put first yet.
        </Text>
      )}
    </View>
  );
}
