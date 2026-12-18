import { RotateCcw } from "lucide-react-native";
import { replacementCancelled } from "@/lib/replacementCancel";
import { Pressable, Text, View } from "react-native";

import { OrderReference } from "@/components/OrderReference";
import { ReadyTime } from "@/components/ReadyTime";
import { StatusChip } from "@/components/StatusChip";
import { oneOrderOn } from "@/lib/oneOrder";
import { usePlatformSettings } from "@/store/platformSettings";
import { useThemeColors } from "@/hooks/useTheme";
import { formatPhp, type Order } from "@/lib/api";
import { groupTag } from "@/lib/basketGroups";
import { orderReferenceSpoken } from "@/lib/orderReference";
import { orderReadyAt } from "@/lib/orderTracker";
import { expressSpecLine, readyLine } from "@/lib/express";
import { readyByDate, readyEarlyLabel, READY_TIME_EXPLANATION } from "@/lib/readyTime";
import { orderFinish } from "@/lib/orderFinish";
import { orderSampleLink } from "@/lib/sampleFirst";
import { shopRecoveryHeadline, shopRecoveryRefundId, shopRecoveryView } from "@/lib/shopRecovery";
import { voucherCashBlockedLine } from "@/lib/voucherCashBlocked";
import { EMPTY_TAXONOMY, taxonomyLabel } from "@/lib/taxonomy";
import {
  formatPriceRange,
  orderPaymentLabel,
  orderStateMeta,
  orderTotalMinor,
  orderWaitingOn,
} from "@/lib/orderState";

type Props = {
  order: Order;
  onPress: () => void;
  /** Offered where reordering makes sense. Omitted, no reorder row renders. */
  onReorder?: () => void;
  updating?: boolean;
};

/**
 * One job in a list.
 *
 * Three levels, so the eye lands in the right place: what state the job is in
 * and whether it needs the client, then what the job is, then the money. The
 * chip carries icon, label and colour, so the row still reads in greyscale.
 *
 * Reorder is a separate control beside the card rather than inside it — a
 * nested button inside a tappable row is ambiguous to touch and to a screen
 * reader.
 */
export function OrderCard({ order, onPress, onReorder, updating = false }: Props) {
  const oneOrderEnabled = usePlatformSettings(s => oneOrderOn(s.settings));
  const colors = useThemeColors();
  const meta = updating
    ? { label: "Updating…", tone: "neutral", icon: "clock" } as const
    : orderStateMeta(order);
  // A cancelled job will not be ready, so it carries no ready date.
  const express = order.expressOrder ?? null;
  // An Express job reads its time on the clock, and has none until a shop takes it (UX review C-09).
  // A refused or unanswered replacement cancelled it: no ready time, and the money is on its way back.
  const cancelledByReplacement = replacementCancelled(order);
  // The shop cancelled an Express job (finding N1): while the client chooses, and once they chose the
  // refund, say so rather than a ready time.
  const recoveryHeld = express && order.shopRecovery && (shopRecoveryView(order) != null || shopRecoveryRefundId(order) != null);
  // Cash cannot be taken for it (voucherCashBlocked): what happens next, never a ready time to come for.
  const recoveryLine = voucherCashBlockedLine(order)
    ?? (recoveryHeld && order.shopRecovery ? shopRecoveryHeadline(order.shopRecovery) : null);
  // Delivered, collected or completed: when it happened, never a ready time still to come (Astra, 885C-48C8-B10B).
  // A cancelled order says when only if nothing about its refund or recovery speaks first.
  const finished = orderFinish(order);
  const finishLine = finished && !(finished.kind === "cancelled" && (recoveryLine || cancelledByReplacement)) ? finished.label : null;
  const expressReady =
    express && !recoveryLine && !cancelledByReplacement && !finished && order.state !== "supplier_assigned"
      ? readyLine(orderReadyAt(order))
      : null;
  const readyBy = express || finished ? null : readyByDate(order.promiseBy);
  // Before a supplier accepts there is no exact price, so the card carries the
  // platform's range and marks it as one. It must never round an estimate into
  // a figure the client could hold GRIDGO to.
  const exactTotal = orderTotalMinor(order);
  const range = order.priceRange;
  const money =
    exactTotal != null
      ? formatPhp(exactTotal)
      : range
        ? formatPriceRange(range.subtotalMinMinor, range.subtotalMaxMinor)
        : "Not priced yet";
  const moneyNote = cancelledByReplacement
    ? "Refund in progress"
    : exactTotal != null
      ? orderPaymentLabel(order)
      : "Estimate";
  const sampleLink = orderSampleLink(order);
  const sampleTag = sampleLink?.tag ?? null;
  const spec = (express ? expressSpecLine(express) : null) ?? [
    // A sample is one piece whatever the listing's unit (gridgo-api#222).
    sampleLink?.kind === "sample" ? "1 sample piece" : `Qty ${order.quantity}`,
    order.size || null,
    // An order can store a material code; never draw the bare slug.
    order.material ? taxonomyLabel(EMPTY_TAXONOMY, order.material) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <View className="gg-card-flush">
      <Pressable
        onPress={onPress}
        disabled={updating}
        accessibilityState={{ busy: updating, disabled: updating }}
        accessibilityRole="button"
        accessibilityLabel={updating ? `${order.title}, ${orderReferenceSpoken(order.id) ?? order.id}. Updating order` : `${order.title}, ${sampleTag ? `${sampleTag}, ` : ""}${order.groupLabel ? `${groupTag(order)}, part of a larger order, ` : ""}${orderReferenceSpoken(order.id) ?? `order ${order.id}`}, ${meta.label}, ${money}${readyEarlyLabel(order) ? `. ${readyEarlyLabel(order)}` : ""}${readyBy ? `. Ready by ${readyBy}. ${READY_TIME_EXPLANATION}` : expressReady ? `. ${expressReady}` : recoveryLine ? `. ${recoveryLine}` : ""}${finishLine ? `. ${finishLine}` : ""}`}
        accessibilityHint={updating ? undefined : orderWaitingOn(order, oneOrderEnabled) ?? undefined}
        className="p-4"
      >
        {({ pressed }) => (
          <>
            <StatusChipRow label={meta.label} tone={meta.tone} icon={meta.icon} />
            <Text
              className="mt-3 text-body-lg font-medium text-text-primary"
              numberOfLines={2}
            >
              {order.title}
            </Text>
            <View className="mt-2 flex-row flex-wrap items-center gap-2">
              <OrderReference id={order.id} />
              {/*
                One group of a larger order: its letter and its date, never its
                shop. One shop on two dates is two groups under one letter.
              */}
              {order.groupLabel ? (
                <View className="gg-chip">
                  <Text className="text-caption text-text-secondary">{groupTag(order)}</Text>
                </View>
              ) : null}
              {/* A paid sample, or the batch made from one (gridgo-api#222). */}
              {sampleTag ? (
                <View className="gg-chip">
                  <Text className="text-caption text-text-secondary">{sampleTag}</Text>
                </View>
              ) : null}
            </View>
            <Text className="mt-1 text-caption text-text-muted" numberOfLines={1}>
              {spec}
            </Text>
            {recoveryLine ? (
              <Text className="mt-3 text-body text-text-primary">{recoveryLine}</Text>
            ) : null}
            {finishLine ? (
              <Text className="mt-3 text-body text-text-secondary" testID="order-card-finished">
                {updating ? "Checking…" : finishLine}
              </Text>
            ) : null}
            {readyBy || expressReady ? (
              <View className="mt-3">
                {/* Keep the date's measured height so a refresh cannot move the following rows. */}
                <View aria-hidden={updating} style={updating ? { opacity: 0 } : undefined}>
                  {readyBy ? (
                    <ReadyTime promiseBy={order.promiseBy} early={readyEarlyLabel(order)} />
                  ) : (
                    <Text className="text-body text-text-primary">{expressReady}</Text>
                  )}
                </View>
                {updating ? <Text className="absolute text-body text-text-muted">Checking ready time…</Text> : null}
              </View>
            ) : null}
            {/* Large text: the payment words take their own line rather than run off the card. */}
            <View className="mt-3 flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <Text className="shrink text-body-lg font-medium text-text-primary">{updating ? "—" : money}</Text>
              <Text className="shrink text-caption text-text-muted">{updating ? "Checking payment…" : moneyNote}</Text>
            </View>
            {pressed ? <View pointerEvents="none" className="gg-pressed absolute inset-0" /> : null}
          </>
        )}
      </Pressable>

      {onReorder ? (
        <Pressable
          disabled={updating}
          accessibilityState={{ busy: updating, disabled: updating }}
          onPress={onReorder}
          accessibilityRole="button"
          accessibilityLabel={`Reorder ${order.title}`}
          style={updating ? { opacity: 0.5 } : undefined}
          className="gg-touch flex-row items-center gap-2 border-t border-outline-subtle px-4 py-3"
        >
          {({ pressed }) => (
            <>
              <RotateCcw size={16} color={colors.textSecondary} strokeWidth={2} />
              <Text className="text-button text-text-secondary">Order this again</Text>
              {pressed ? <View pointerEvents="none" className="gg-pressed absolute inset-0" /> : null}
            </>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

/** The chip on its own line, so a long state label never squeezes the title. */
function StatusChipRow({
  label,
  tone,
  icon,
}: {
  label: string;
  tone: React.ComponentProps<typeof StatusChip>["tone"];
  icon: React.ComponentProps<typeof StatusChip>["icon"];
}) {
  return (
    <View className="flex-row">
      <StatusChip tone={tone} label={label} icon={icon} />
    </View>
  );
}
