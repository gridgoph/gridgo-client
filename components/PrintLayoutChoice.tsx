import { Check, Info } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";
import { LayoutGlyph } from "@/components/icons/LayoutGlyph";

import { useThemeColors } from "@/hooks/useTheme";
import type { PrintLayoutCode } from "@/lib/api";
import { layoutHint, layoutLabel, type KnownLayout } from "@/lib/printLayout";

type Props = {
  layouts: KnownLayout[];
  selected: PrintLayoutCode | null;
  onSelect: (layout: KnownLayout) => void;
  /** Step number on the listing; null where it is not one of the numbered steps. */
  step: number | null;
  disabled?: boolean;
  /** Under Fit to paper once it is picked: the drawing scale changes. */
  scaleNote?: string | null;
  /** After a continue tap: the shop needs a layout before it can print. */
  error?: string | null;
};

/**
 * How the file sits on the paper (gridgo-client#245).
 *
 * Drawn as one more step of the shop's order form, with the same circle a
 * required answer gets, because that is what it is: the shop needs it before
 * it can print a drawing at the right scale. Nothing is ticked until the
 * client ticks it.
 *
 * Each row carries a small picture of its own placement — the page filling
 * the paper, sitting in its middle, or starting from its corner. The words
 * say the same thing, so the picture is never the only way to tell them apart.
 */
export function PrintLayoutChoice({ layouts, selected, onSelect, step, disabled = false, scaleNote, error }: Props) {
  const colors = useThemeColors();
  const heading = step != null ? `STEP ${step} · LAYOUT` : "LAYOUT";
  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between gap-3">
        <Text className="min-w-0 flex-1 text-overline text-text-muted">{heading}</Text>
        <View className="rounded-pill border border-outline px-2 py-0.5">
          <Text className="text-caption text-text-secondary">Pick 1</Text>
        </View>
      </View>
      <Text className="text-caption text-text-muted">How your file sits on the paper.</Text>
      <View
        className={error ? "gg-card-flush border border-error" : "gg-card-flush"}
        accessibilityRole="radiogroup"
        accessibilityLabel="Layout"
        testID="print-layout-choice"
      >
        {layouts.map((layout, index) => {
          const chosen = layout === selected;
          return (
            <View key={layout} className={index === 0 ? undefined : "border-t border-outline-subtle"}>
              <Pressable
                onPress={() => onSelect(layout)}
                disabled={disabled}
                accessibilityRole="radio"
                accessibilityState={{ checked: chosen, disabled }}
                accessibilityLabel={`${layoutLabel(layout)}. ${layoutHint(layout)}`}
                className="gg-touch flex-row items-center gap-3 px-4 py-3"
              >
                {({ pressed }) => (
                  <>
                    <Marker selected={chosen} />
                    <LayoutGlyph layout={layout} selected={chosen} />
                    <View className="min-w-0 flex-1 gap-0.5">
                      <Text className="text-body text-text-primary">{layoutLabel(layout)}</Text>
                      <Text className="text-caption text-text-muted">{layoutHint(layout)}</Text>
                    </View>
                    {pressed && !disabled ? (
                      <View pointerEvents="none" className="gg-pressed absolute inset-0" />
                    ) : null}
                  </>
                )}
              </Pressable>
              {chosen && layout === "fit_to_paper" && scaleNote ? (
                <View
                  className="flex-row items-start gap-2 px-4 pb-3"
                  accessible
                  accessibilityLiveRegion="polite"
                  accessibilityLabel={scaleNote}
                >
                  <View className="pt-0.5">
                    <Info size={14} color={colors.info} strokeWidth={2} aria-hidden />
                  </View>
                  <Text className="min-w-0 flex-1 text-caption text-text-secondary">{scaleNote}</Text>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
      {error ? (
        <Text accessibilityRole="alert" className="text-caption text-error">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function Marker({ selected }: { selected: boolean }) {
  const colors = useThemeColors();
  if (!selected) {
    return <View className="h-[18px] w-[18px] rounded-pill border border-outline" aria-hidden />;
  }
  return (
    <View className="h-[18px] w-[18px] items-center justify-center rounded-pill border border-accent bg-accent" aria-hidden>
      <Check size={12} color={colors.accentOn} strokeWidth={3} />
    </View>
  );
}
