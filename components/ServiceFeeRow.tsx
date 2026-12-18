import { Info } from "lucide-react-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { useThemeColors } from "@/hooks/useTheme";
import { formatPhp } from "@/lib/api";
import {
  SERVICE_FEE_EXPLAINER,
  serviceFeeLabel,
} from "@/lib/serviceFee";

type Props = {
  amountMinor?: number | null;
  rateBps: number | null;
  /** Explicit row label (e.g. "GRIDGO service fee" on Express), overriding `serviceFeeLabel`. */
  label?: string;
  /** Pre-formatted peso value (e.g. "₱0.50", "₱5"), overriding `formatPhp(amountMinor)`. */
  valueText?: string | null;
  /** Optional previous peso amount shown struck through beside `valueText` (price discussion). */
  wasText?: string | null;
  /** Shown when the amount is not known yet. */
  pendingLabel?: string;
  /**
   * Tap-to-explain only. Printing already includes the fee, so this row
   * must not show a peso amount that looks like a second charge.
   */
  explainOnly?: boolean;
  /** Close the row with a hairline, as in a list of SpecRows. Off on the slip. */
  divider?: boolean;
  /** Tighter vertical spacing inside cards and breakdown boxes. */
  compact?: boolean;
  /** Quiet info glyph beside the label so clients know the row expands on tap. */
  showInfoIcon?: boolean;
};

/**
 * Printing + delivery's missing third line — or, on client checkout and
 * receipt, an explainer for a fee that is already inside Printing.
 *
 * The amount is the row when this is a charged split (such as Express, which
 * shows GRIDGO's service fee in pesos). Tapping it is how a client asks what
 * the fee is for — the explainer is not a second yellow control, and it is not
 * on screen until they ask.
 */
export function ServiceFeeRow({
  amountMinor,
  rateBps,
  label: customLabel,
  valueText,
  wasText = null,
  pendingLabel = "—",
  explainOnly = false,
  divider = true,
  compact = false,
  showInfoIcon = false,
}: Props) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  const label = customLabel ?? serviceFeeLabel(rateBps);
  const value = explainOnly
    ? null
    : valueText !== undefined
      ? valueText
      : amountMinor == null
        ? pendingLabel
        : formatPhp(amountMinor);
  const moreLabel = open ? "View less" : "View more";
  const spokenLabel = explainOnly
    ? `${label}. ${moreLabel}`
    : value != null
      ? `${label}, ${wasText ? `was ${wasText}, now ` : ""}${value}`
      : label;

  return (
    <View className={divider ? "border-b border-outline-subtle" : undefined}>
      <Pressable
        onPress={() => setOpen((current) => !current)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={spokenLabel}
        accessibilityHint="What the service fee is for"
        hitSlop={compact ? 10 : undefined}
        className={compact ? "flex-row items-center justify-between gap-3 py-0.5" : "flex-row items-baseline justify-between gap-4 py-3"}
      >
        <View className="min-w-0 shrink flex-row items-center gap-1">
          <Text className="min-w-0 shrink text-body text-text-secondary">{label}</Text>
          {showInfoIcon ? <Info size={14} color={colors.textMuted} strokeWidth={2} aria-hidden /> : null}
        </View>
        {value != null ? (
          // An amount is never broken: at text 2.0 "₱7.50" read "₱7.5" over a lone "0"
          // (dev-client-layout-20261218). The label beside it wraps instead.
          <View testID="service-fee-amount" className="shrink-0 flex-row items-baseline gap-1.5">
            {wasText ? (
              <Text
                className="text-body text-text-muted"
                style={{ textDecorationLine: "line-through" }}
                accessibilityLabel={`was ${wasText}`}
              >
                {wasText}
              </Text>
            ) : null}
            <Text className="text-body text-text-primary">{value}</Text>
          </View>
        ) : explainOnly ? (
          <Text className="shrink text-button text-text-primary">{moreLabel}</Text>
        ) : null}
      </Pressable>
      {open ? (
        <Text className={compact ? "pt-1 text-caption text-text-muted" : "pb-3 text-caption text-text-muted"}>
          {SERVICE_FEE_EXPLAINER}
        </Text>
      ) : null}
    </View>
  );
}
