import { Check } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";

import { SecondaryButton } from "@/components/SecondaryButton";
import { useThemeColors } from "@/hooks/useTheme";
import { formatPhp, type CatalogItem } from "@/lib/api";
import {
  availableAxisChoices,
  tableAxisList,
  type TableAxisChoice,
  type TableAxisKey,
  type TableAxisSelection,
  type TableChoiceModel,
} from "@/lib/tableChoices";
import { useServiceFeeRateBps } from "@/store/platformSettings";

type Props = {
  item: Pick<CatalogItem, "basePriceMinor" | "clientBasePriceMinor">;
  model: TableChoiceModel;
  /** First step number for this table's axes (Row, Column, optional Extra). */
  stepStart: number;
  /** Current axis picks. */
  axes: TableAxisSelection;
  /** Resolved option id when all axes are chosen (or a stale unavailable id). */
  selectedOptionId: string | undefined;
  /** Inline validation error per axis. */
  axisError: (axis: TableAxisKey) => string | null;
  /** Layout y registration for scrolling to the first missing axis. */
  onAxisLayout?: (axis: TableAxisKey, y: number) => void;
  /** Called when the user picks or toggles a choice on an axis. */
  onPickAxis: (axis: TableAxisKey, key: string) => void;
  /** Called to clear an unavailable saved selection. */
  onClearUnavailable: () => void;
};

/**
 * Axis-grouped choice controls for an Add products price-table listing.
 *
 * Reuses the exact card, radio marker, typography and light/dark tokens of
 * `OptionGroupPicker`, splitting the flat priced-box options into Row, Column
 * and (when present) Extra controls so the client picks only pairs the shop
 * priced.
 */
export function TableOptionPicker({
  item,
  model,
  stepStart,
  axes,
  selectedOptionId,
  axisError,
  onAxisLayout,
  onPickAxis,
  onClearUnavailable,
}: Props) {
  const rate = useServiceFeeRateBps();
  const unavailable =
    Boolean(selectedOptionId) &&
    !model.group.options.some((option) => option.id === selectedOptionId);
  const axisList = tableAxisList(model);

  return (
    <View className="gap-8">
      {unavailable ? (
        <View className="gap-2">
          <Text className="text-body text-text-secondary">
            Your selected option is no longer available.
          </Text>
          <SecondaryButton label="Remove unavailable selection" onPress={onClearUnavailable} />
        </View>
      ) : null}

      {axisList.map(({ axis, header }, index) => {
        const choices = availableAxisChoices(model, item, axes, axis, rate);
        const error = axisError(axis);
        const heading = `STEP ${stepStart + index} · ${header.toUpperCase()}`;
        return (
          <View
            key={axis}
            testID={`listing-field-axis:${model.group.id}:${axis}`}
            collapsable={false}
            onLayout={(event) => onAxisLayout?.(axis, event.nativeEvent.layout.y)}
            className="gap-3"
          >
            <View className="flex-row items-center justify-between gap-3">
              <Text className="min-w-0 flex-1 text-overline text-text-muted">{heading}</Text>
              <View className="rounded-pill border border-outline px-2 py-0.5">
                <Text className="text-caption text-text-secondary">Pick 1</Text>
              </View>
            </View>

            <View
              className={error ? "gg-card-flush border border-error" : "gg-card-flush"}
              testID={`table-axis-${axis}`}
            >
              {choices.map((choice, rowIndex) => (
                <AxisRow
                  key={choice.key}
                  choice={choice}
                  header={header}
                  selected={axes[axis] === choice.key}
                  first={rowIndex === 0}
                  onPress={() => onPickAxis(axis, choice.key)}
                />
              ))}
            </View>

            {error ? (
              <Text accessibilityRole="alert" className="text-caption text-error">
                {error}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function AxisRow({
  choice,
  header,
  selected,
  first,
  onPress,
}: {
  choice: TableAxisChoice;
  header: string;
  selected: boolean;
  first: boolean;
  onPress: () => void;
}) {
  const priceText = axisPriceLabel(choice);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      accessibilityLabel={`${choice.label}, ${header}`}
      accessibilityHint={priceText ?? undefined}
      className={
        first
          ? "gg-touch flex-row items-center gap-3 px-4 py-3"
          : "gg-touch flex-row items-center gap-3 border-t border-outline-subtle px-4 py-3"
      }
    >
      {({ pressed }) => (
        <>
          <RadioMarker selected={selected} />
          <View className="min-w-0 flex-1 gap-0.5">
            <Text className="text-body text-text-primary">{choice.label}</Text>
            {choice.hint ? (
              <Text className="text-caption text-text-muted">{choice.hint}</Text>
            ) : null}
          </View>
          {priceText ? (
            <Text className="text-body text-text-primary">{priceText}</Text>
          ) : null}
          {pressed ? (
            <View pointerEvents="none" className="gg-pressed absolute inset-0" />
          ) : null}
        </>
      )}
    </Pressable>
  );
}

function axisPriceLabel(choice: TableAxisChoice): string | null {
  if (choice.priceMinMinor == null || choice.priceMaxMinor == null) return null;
  if (choice.priceMinMinor === choice.priceMaxMinor) {
    return formatPhp(choice.priceMinMinor);
  }
  return `From ${formatPhp(choice.priceMinMinor)}`;
}

function RadioMarker({ selected }: { selected: boolean }) {
  const colors = useThemeColors();
  if (!selected) {
    return (
      <View
        className="h-[18px] w-[18px] rounded-pill border border-outline"
        aria-hidden
      />
    );
  }
  return (
    <View
      className="h-[18px] w-[18px] items-center justify-center rounded-pill border border-accent bg-accent"
      aria-hidden
    >
      <Check size={12} color={colors.accentOn} strokeWidth={3} />
    </View>
  );
}
