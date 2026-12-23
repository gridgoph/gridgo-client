import { Text, View } from "react-native";

import {
  MATCH_PREP_STEPS,
  matchPrepAccessibilityLabel,
  type MatchPrepStepId,
} from "@/lib/orderSteps";

/** These choices can be skipped by an existing basket, so avoid step numbers. */
export function MatchPrepNote({ current }: { current: MatchPrepStepId }) {
  const active = MATCH_PREP_STEPS.findIndex((step) => step.id === current);
  return (
    <View
      className="mb-4 flex-row flex-wrap gap-2"
      accessible
      accessibilityRole="text"
      accessibilityLabel={matchPrepAccessibilityLabel(current)}
    >
      {MATCH_PREP_STEPS.map((step, index) => (
        <View key={step.id} className="min-w-0 flex-1 gap-1.5">
          <View className={index <= active ? "h-1 rounded-full bg-brand" : "h-1 rounded-full bg-outline"} />
          <Text className={index === active ? "text-caption font-bold text-text-primary" : "text-caption text-text-secondary"}>
            {step.label}
          </Text>
        </View>
      ))}
    </View>
  );
}
