import { CalendarDays, ChevronDown, ChevronUp, Plus } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { lineName } from "@/lib/basket";
import { Pressable } from "@/components/Pressable";

import { VOUCHER_SHARE_LABEL, voucherAmount } from "@/lib/vouchers";
import { useThemeColors } from "@/hooks/useTheme";
import { formatPhp } from "@/lib/api";
import { addMoreFromLabel, deliveryOf, groupDateLine, type ShopGroupView } from "@/lib/basketGroups";
import { listingZoneLine } from "@/lib/distanceZone";
import { MEMBER_PERK_LABEL } from "@/lib/memberships";
import { discountAmount, ORGANIZATION_DISCOUNT_LABEL } from "@/lib/organization";

/**
 * The letter a shop group goes by, set as a plate.
 *
 * GRIDGO names groups "Shop A", "Shop B" and never by who the shop is, so the
 * letter is the group's whole identity on every screen — checkout, the order
 * and the receipt draw the same plate, and a client learns "B" once. Ink on a
 * quiet panel, never yellow: a group is a thing to tell apart, not to press.
 */
export function GroupPlate({ letter, size = "md" }: { letter: string; size?: "sm" | "md" }) {
  return (
    <View
      aria-hidden
      className={
        size === "sm"
          ? "h-7 w-7 items-center justify-center rounded-field border border-outline bg-surface-variant"
          : "h-10 w-10 items-center justify-center rounded-field border border-outline bg-surface-variant"
      }
    >
      <Text
        className={
          size === "sm"
            ? "text-caption font-bold text-text-primary"
            : "text-h3 font-bold text-text-primary"
        }
      >
        {letter}
      </Text>
    </View>
  );
}

type Props = {
  group: ShopGroupView;
  /** Collected at GRIDGO Office rather than delivered. */
  pickup: boolean;
  /**
   * A hub pick-up fee is charged once for the whole order. Each group's share
   * is not a charge of its own, so the group says so instead of a figure.
   */
  sharedPickupFee?: boolean;
  busy: boolean;
  /** Keep any products requiring action visible during validation. */
  needsAttention?: boolean;
  late?: boolean;
  /** The group's basket lines, drawn by checkout. */
  children: ReactNode;
  onAddMore: () => void;
  /** Move this group's products to another date. */
  onChangeDate?: () => void;
  /** The client tried to place the order and this group still has no date. */
  dateError?: boolean;
  /** The "Deliver separately" choice for this shop, drawn under the date (gridgo-api#275). */
  deliveryChoice?: ReactNode;
};

/**
 * One group of a multi-group basket on checkout: one delivery from one shop
 * (gridgo-api#117, gridgo-client#189).
 *
 * Plate and label, the date it is needed by, what the group's items come to,
 * its lines, then its own delivery fee — each shop delivers each date on its
 * own, so each has one — and the way to add more from the same shop for the
 * same date, which rides with it at no extra delivery fee.
 */
export function ShopGroupSection({
  group,
  pickup,
  sharedPickupFee = false,
  busy,
  needsAttention = false,
  late = false,
  children,
  onAddMore,
  onChangeDate,
  dateError = false,
  deliveryChoice,
}: Props) {
  const colors = useThemeColors();
  const [collapsed, setCollapsed] = useState(false);
  const expanded = !collapsed || needsAttention;
  const Chevron = expanded ? ChevronUp : ChevronDown;
  const count = group.lines.length;
  // "Delivery 1 of 2" once this shop goes out separately; nothing otherwise.
  const ofCount = deliveryOf(group);
  const items = count === 1 ? "1 item" : `${count} items`;
  const zone = listingZoneLine({
    distanceZone: group.zone,
    distanceKm: group.distanceKm ?? undefined,
  });

  return (
    <View
      className="gg-card-flush"
      testID={`shop-group-${group.letter}`}
    >
      <View className="flex-row items-center bg-surface-variant py-3 pl-3 pr-1">
        <View
          className="min-w-0 flex-1 flex-row items-center gap-3"
          accessible
          accessibilityRole="header"
          accessibilityLabel={`${group.label}. ${ofCount ? `${ofCount}. ` : ""}${groupDateLine(group.deadline)}. ${items}. ${group.itemsMinor == null ? "Price not yet known" : formatPhp(group.itemsMinor)}`}
        >
          <View aria-hidden className="h-10 w-10 items-center justify-center rounded-field border border-action-yellow-rule bg-action-yellow-soft">
            <Text className="text-h3 text-text-primary">{group.letter}</Text>
          </View>
          <View className="min-w-0 flex-1 gap-0.5">
            <Text className="text-body-lg font-bold text-text-primary">{group.label}</Text>
            <Text className="text-caption text-text-secondary">{ofCount ? `${ofCount} · ${items}` : items}</Text>
          </View>
          <View className="shrink items-end gap-0.5">
            <Text className="text-body font-bold text-text-primary">
              {group.itemsMinor == null ? "Not yet" : formatPhp(group.itemsMinor)}
            </Text>
            <Text className="text-caption text-text-secondary">Item subtotal</Text>
          </View>
        </View>
        {!needsAttention ? (
          <Pressable
            className="gg-touch items-center justify-center active:opacity-60"
            accessibilityRole="button"
            accessibilityLabel={`${expanded ? "Hide" : "Show"} items from ${group.label}. ${groupDateLine(group.deadline)}`}
            accessibilityState={{ expanded }}
            onPress={() => setCollapsed(!collapsed)}
          >
            <Chevron size={20} color={colors.textPrimary} aria-hidden />
          </Pressable>
        ) : <View className="w-2" />}
      </View>

      <Pressable
        onPress={onChangeDate}
        disabled={!onChangeDate || busy}
        accessibilityRole="button"
        accessibilityLabel={`${group.label}: ${groupDateLine(group.deadline)}. ${group.deadline ? "Change the date" : "Choose a date"}.`}
        accessibilityState={{ disabled: !onChangeDate || busy }}
        testID={`shop-group-date-${group.letter}`}
        className={
          dateError
            ? "gg-touch flex-row items-center gap-2 border-b border-error px-3 py-2"
            : "gg-touch flex-row items-center gap-2 border-b border-outline-subtle px-3 py-2"
        }
        style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
      >
        <CalendarDays size={16} color={dateError ? colors.error : colors.textPrimary} strokeWidth={2} aria-hidden />
        <Text
          className={
            dateError
              ? "min-w-0 flex-1 text-body font-medium text-error"
              : "min-w-0 flex-1 text-body font-medium text-text-primary"
          }
        >
          {groupDateLine(group.deadline)}
        </Text>
        {onChangeDate ? (
          <Text className="text-button text-text-primary">{group.deadline ? "Change" : "Choose"}</Text>
        ) : null}
      </Pressable>

      {deliveryChoice}

      {expanded ? children : (
        <View className="gap-1 px-3 py-2">
          <Text className="text-body text-text-primary" numberOfLines={2}>
            {group.lines.map((line) => lineName(line)).join(" · ")}
          </Text>
          {late ? <Text className="text-caption font-medium text-warning">Ready after your requested date</Text> : null}
        </View>
      )}

      <View className="flex-row flex-wrap items-center justify-between gap-2 border-t border-outline-subtle px-3 py-3">
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="text-body text-text-secondary">
            {pickup
              ? "Brought to GRIDGO Office"
              : ofCount
                ? `${ofCount} from ${group.label}`
                : `Delivery from ${group.label}`}
          </Text>
          {!pickup && zone ? <Text className="text-caption text-text-muted">{zone}</Text> : null}
        </View>
        <Text className="shrink text-body font-medium text-text-primary">
          {pickup && sharedPickupFee
            ? "In the one pick-up fee"
            : group.deliveryFeeMinor == null
              ? "Set with your address"
              : group.deliveryFeeMinor === 0
                ? pickup
                  ? "No charge"
                  : formatPhp(0)
                : formatPhp(group.deliveryFeeMinor)}
        </Text>
      </View>

      {group.organizationDiscountMinor > 0 ? (
        <View
          className="flex-row flex-wrap items-baseline justify-between gap-2 px-3 pb-2"
          accessible
          accessibilityLabel={`${ORGANIZATION_DISCOUNT_LABEL} on ${group.label}, minus ${formatPhp(group.organizationDiscountMinor)}`}
        >
          <Text className="text-body text-text-secondary">{ORGANIZATION_DISCOUNT_LABEL}</Text>
          <Text className="text-body font-medium text-success">{discountAmount(group.organizationDiscountMinor)}</Text>
        </View>
      ) : null}

      {group.memberPerkMinor ? (
        <View
          className="flex-row flex-wrap items-baseline justify-between gap-2 px-3 pb-2"
          accessible
          accessibilityLabel={`${MEMBER_PERK_LABEL} on ${group.label}, minus ${formatPhp(group.memberPerkMinor)}`}
        >
          <Text className="text-body text-text-secondary">{MEMBER_PERK_LABEL}</Text>
          <Text className="text-body font-medium text-success">{discountAmount(group.memberPerkMinor)}</Text>
        </View>
      ) : null}

      {group.voucherDiscountMinor ? (
        <View
          className="flex-row flex-wrap items-baseline justify-between gap-2 px-3 pb-2"
          accessible
          accessibilityLabel={`${VOUCHER_SHARE_LABEL} on ${group.label}, minus ${formatPhp(group.voucherDiscountMinor)}`}
        >
          <Text className="text-body text-text-secondary">{VOUCHER_SHARE_LABEL}</Text>
          <Text className="text-body font-medium text-success">{voucherAmount(group.voucherDiscountMinor)}</Text>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${addMoreFromLabel(group.label, group.deadline)}. No extra delivery fee.`}
        className="gg-touch flex-row items-center justify-center gap-2 border-t border-outline-subtle px-3 py-2 active:opacity-60"
        disabled={busy}
        onPress={onAddMore}
      >
        <Plus size={17} color={colors.textPrimary} strokeWidth={2.5} aria-hidden />
        <Text className="shrink text-center text-button text-text-primary">Add more from {group.label}</Text>
      </Pressable>
    </View>
  );
}
