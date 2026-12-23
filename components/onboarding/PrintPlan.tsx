import { Text, View } from "react-native";

import { PrintSticker } from "@/components/PrintSticker";
import { PrintTimingIcon } from "@/components/PrintTimingArt";
import { priorityLabel, type Priority, type PriorityRanking } from "@/lib/priorities";

function icon(priority: Priority) {
  if (priority === "speed") return <PrintTimingIcon answer="soon" size={30} />;
  return <PrintSticker name={priority === "quality" ? "certificate" : priority === "cost" ? "wallet" : "pin"} size={30} />;
}

/** The saved order, read left to right. The first one is lit. */
export function PrintPlan({ ranking }: { ranking: PriorityRanking }) {
  return (
    <View className="w-full max-w-sm flex-row gap-2" accessible accessibilityLabel={`Your order: ${ranking.map(priorityLabel).join(", ")}`}>
      {ranking.map((priority, index) => (
        <View key={priority} className={index === 0
          ? "flex-1 items-center gap-1 rounded-card bg-action-yellow px-1 py-2"
          : "flex-1 items-center gap-1 rounded-card border border-outline bg-surface px-1 py-2"}>
          <View className="flex-row items-center gap-0.5">
            <Text maxFontSizeMultiplier={1.2} className={index === 0 ? "text-body font-bold text-action-yellow-on" : "text-body font-bold text-text-secondary"}>{index + 1}</Text>
            {icon(priority)}
          </View>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit
            className={index === 0 ? "text-caption font-bold text-action-yellow-on" : "text-caption font-medium text-text-primary"}>
            {priorityLabel(priority)}
          </Text>
        </View>
      ))}
    </View>
  );
}
