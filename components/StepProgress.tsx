import { useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";

type Props = {
  labels: readonly string[];
  currentIndex: number;
  name?: string;
};

/** A single announcement for the current step. Condense labels when columns get too narrow. */
export function StepProgress({ labels, currentIndex, name = "Step" }: Props) {
  const { width, fontScale } = useWindowDimensions();
  const [available, setAvailable] = useState<number>();
  if (!labels[currentIndex]) return null;
  const longest = Math.max(...labels.map((label) => label.length));
  const compact = (available ?? width - 36) / fontScale < (longest * 7 + 10) * labels.length;
  const label = `${name} ${currentIndex + 1} of ${labels.length}: ${labels[currentIndex]}`;

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 1, now: currentIndex + 1, max: labels.length }}
      onLayout={({ nativeEvent }) => setAvailable(nativeEvent.layout.width)}
      className="gap-2"
    >
      <View className="flex-row gap-1.5" aria-hidden>
        {labels.map((stage, index) => {
          const reached = index <= currentIndex;
          const here = index === currentIndex;
          return (
            <View key={stage} className="flex-1 gap-1.5">
              <View className={reached ? "h-1 rounded-pill bg-accent" : "h-1 rounded-pill bg-outline"} />
              {compact ? null : (
                <Text
                  className={
                    here
                      ? "text-caption font-medium text-text-primary"
                      : reached
                        ? "text-caption text-text-secondary"
                        : "text-caption text-text-muted"
                  }
                >
                  {stage}
                </Text>
              )}
            </View>
          );
        })}
      </View>
      {compact ? (
        <Text aria-hidden className="text-caption font-medium text-text-primary">
          {currentIndex + 1} of {labels.length} · {labels[currentIndex]}
        </Text>
      ) : null}
    </View>
  );
}
