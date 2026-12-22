import { Check } from "lucide-react-native";
import { Text, View } from "react-native";

import { useThemeColors } from "@/hooks/useTheme";

/** The short step is shared by flat option groups and multi-axis tables. */
export function OptionHeading({ name, step, required }: {
  name: string;
  step: number | null;
  required: boolean;
}) {
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${step != null ? `Step ${step}. ` : ""}${name}. ${required ? "Choose one" : "Optional"}`}
      className="flex-row flex-wrap items-center gap-x-2 gap-y-1"
    >
      {step != null ? (
        <View aria-hidden className="min-h-6 min-w-6 items-center justify-center rounded-pill bg-surface-variant px-1">
          <Text className="text-caption font-bold text-text-primary">{step}</Text>
        </View>
      ) : null}
      <Text className="min-w-0 flex-1 text-body-lg font-bold text-text-primary">{name}</Text>
      {!required ? <Text className="text-caption text-text-secondary">Optional</Text> : null}
    </View>
  );
}

/** Required choices are round. Optional add-ons can also be unchecked. */
export function OptionMarker({ required, selected }: { required: boolean; selected: boolean }) {
  const colors = useThemeColors();
  const shape = required ? "rounded-pill" : "rounded-sm";
  return (
    <View
      aria-hidden
      className={`h-5 w-5 items-center justify-center border ${shape} ${selected ? "border-accent bg-accent" : "border-text-muted"}`}
    >
      {selected ? <Check size={14} color={colors.accentOn} strokeWidth={3} /> : null}
    </View>
  );
}
