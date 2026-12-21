import {
  MapPin,
  PackageCheck,
  Printer,
  ShoppingBag,
  Store,
  Truck,
  type LucideIcon,
} from "lucide-react-native";
import { useState } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";

import { useThemeColors } from "@/hooks/useTheme";
import {
  stagesForRail,
  type OrderStage,
  type FulfilmentRailKind,
  type OrderStageKey,
} from "@/lib/orderStages";

const ICONS: Record<OrderStageKey, LucideIcon> = {
  order: ShoppingBag,
  printing: Printer,
  dispatch: Truck,
  delivered: MapPin,
  to_office: Truck,
  counter: Store,
  ready: Store,
  collected: PackageCheck,
};

type Props = {
  /** Index into the rail for `kind`. Nothing renders for null. */
  currentIndex: number | null;
  /** Office collect jobs use Counter, shop pickups Collected, not Delivered. */
  kind?: FulfilmentRailKind;
  /**
   * `full` is the notification rail — icon discs and a connector.
   * `compact` is the same four stages as segments under a summary row, where
   * a 56pt rail three times over would push the rest of Home off the screen.
   * `meter` is the segments alone, for a card that names the stage in words
   * beside it — the notification card's top strip.
   */
  variant?: "full" | "compact" | "meter";
};

/**
 * Where a job has got to — delivery (Order · Printing · Dispatch · Delivered)
 * office collect (Order · Printing · To office · Counter) or shop pickup
 * (Order · Printing · Ready · Collected).
 *
 * Carried over from the legacy GRIDGO notification, which is where the idea
 * earns its place — a notification that shows the job's position tells you
 * whether it needs you without opening anything.
 *
 * Two things about it are deliberately not the legacy version's. It is
 * monochrome: the legacy rail filled its reached dots with brand yellow, and a
 * list of ten notifications would then carry ten yellow elements against a
 * design system that spends yellow once per screen. And it does not lean on
 * colour at all — a reached stage is a filled disc with an inked label, an
 * unreached one is an outline with a muted label, so the rail reads the same
 * in greyscale as in colour.
 */
export function OrderStageRail({ currentIndex, kind = "delivery", variant = "full" }: Props) {
  const colors = useThemeColors();
  const stages = stagesForRail(kind);
  if (currentIndex == null) return null;
  const current = stages[currentIndex];
  if (!current) return null;

  const label = `Stage ${currentIndex + 1} of ${stages.length}: ${current.label}`;

  if (variant === "meter") {
    return (
      <View
        className="flex-row items-center gap-0.5"
        accessibilityRole="progressbar"
        accessibilityLabel={label}
      >
        {stages.map((stage, index) =>
          index <= currentIndex ? (
            <View key={stage.key} className="h-1.5 w-3 rounded-pill bg-accent" />
          ) : (
            // Not `bg-outline`: in Dark that is within a shade of the unread
            // card's surface, and the unreached half of the meter vanished.
            <View
              key={stage.key}
              className="h-1.5 w-3 rounded-pill"
              style={{ backgroundColor: colors.textMuted, opacity: 0.35 }}
            />
          ),
        )}
      </View>
    );
  }

  if (variant === "compact") {
    return <CompactRail stages={stages} currentIndex={currentIndex} label={label} />;
  }

  return (
    <View
      className="flex-row"
      accessibilityRole="progressbar"
      accessibilityLabel={label}
    >
      {stages.map((stage, index) => {
        const reached = index <= currentIndex;
        const current = index === currentIndex;
        const Icon = ICONS[stage.key];

        return (
          <View key={stage.key} className="flex-1 items-center gap-2">
            {/* The connector sits behind the disc row and stops at the ends,
                so the rail never trails off past the first or last stage. */}
            <View className="h-8 w-full items-center justify-center">
              {index > 0 ? (
                <View
                  className={
                    reached
                      ? "absolute left-0 right-1/2 h-0.5 bg-accent"
                      : "absolute left-0 right-1/2 h-0.5 bg-outline"
                  }
                />
              ) : null}
              {index < stages.length - 1 ? (
                <View
                  className={
                    index < currentIndex
                      ? "absolute left-1/2 right-0 h-0.5 bg-accent"
                      : "absolute left-1/2 right-0 h-0.5 bg-outline"
                  }
                />
              ) : null}
              <View
                className={
                  reached
                    ? "h-8 w-8 items-center justify-center rounded-pill bg-accent"
                    : "h-8 w-8 items-center justify-center rounded-pill border border-outline bg-surface"
                }
              >
                <Icon
                  size={16}
                  strokeWidth={2}
                  color={reached ? colors.accentOn : colors.textMuted}
                />
              </View>
            </View>
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.4}
              className={
                current
                  ? "text-caption font-bold text-text-primary"
                  : reached
                    ? "text-caption text-text-secondary"
                    : "text-caption text-text-muted"
              }
            >
              {stage.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** Tailwind `gap-1.5`, between the compact rail's columns. */
const COMPACT_GAP = 6;

const compactLabelClass = (reached: boolean, here: boolean) =>
  here
    ? "text-caption font-bold text-text-primary"
    : reached
      ? "text-caption text-text-secondary"
      : "text-caption text-text-muted";

/**
 * Four segments, each named under it, while every name fits its column.
 *
 * At large text on a narrow phone they do not: "To office" was cut to
 * "To offi…", and wrapped it broke "Printing" mid-word (QA
 * dev-voucherhistory-20261218). The names are measured on one line, out of
 * sight; when any is wider than its column, the segments stay and the stage
 * the job is at is named once beneath them, whole, with its place in the four.
 */
function CompactRail({ stages, currentIndex, label }: { stages: OrderStage[]; currentIndex: number; label: string }) {
  const [railWidth, setRailWidth] = useState(0);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const column = (railWidth - COMPACT_GAP * (stages.length - 1)) / stages.length;
  const measured = railWidth > 0 && stages.every((stage) => widths[stage.key] != null);
  const fits = !measured || stages.every((stage) => widths[stage.key] <= column + 0.5);
  const current = stages[currentIndex];

  const measure = (key: string) => (event: LayoutChangeEvent) => {
    const width = Math.ceil(event.nativeEvent.layout.width);
    setWidths((previous) => (previous[key] === width ? previous : { ...previous, [key]: width }));
  };

  return (
    <View
      className="gap-1.5"
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 1, now: currentIndex + 1, max: stages.length }}
      onLayout={(event) => setRailWidth(event.nativeEvent.layout.width)}
    >
      <View className="flex-row gap-1.5">
        {stages.map((stage, index) => {
          const reached = index <= currentIndex;
          return (
            <View key={stage.key} className="flex-1 items-center gap-1.5">
              {/* Segments carry the position; the labels under them say what
                  the position means. Filled versus outlined, never colour
                  alone, so the bar reads the same in greyscale. */}
              <View className={reached ? "h-1.5 w-full rounded-pill bg-brand" : "h-1.5 w-full rounded-pill bg-outline"} />
              {fits ? (
                <Text numberOfLines={1} maxFontSizeMultiplier={1.3} className={compactLabelClass(reached, index === currentIndex)}>
                  {stage.label}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
      {fits ? null : (
        <View className="flex-row flex-wrap items-baseline gap-x-2">
          <Text maxFontSizeMultiplier={1.3} className={compactLabelClass(true, true)}>
            {current.label}
          </Text>
          <Text maxFontSizeMultiplier={1.3} className="text-caption text-text-muted">
            {`Step ${currentIndex + 1} of ${stages.length}`}
          </Text>
        </View>
      )}
      {/* Each name at its natural width, out of sight and out of the accessibility tree. */}
      <View
        pointerEvents="none"
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="absolute left-0 top-0 flex-row opacity-0"
      >
        {stages.map((stage) => (
          // Measured on a box around the name: the web build reports a scaled name's own width unscaled.
          <View key={stage.key} onLayout={measure(stage.key)}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.3} className="text-caption font-bold">
              {stage.label}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
