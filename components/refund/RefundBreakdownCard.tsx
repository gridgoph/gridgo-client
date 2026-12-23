import { Text, View } from "react-native";

import { ServiceFeeRow } from "@/components/ServiceFeeRow";
import { SpecRow } from "@/components/SpecRow";
import { formatPhp, type Order, type RefundAmounts } from "@/lib/api";
import { refundBreakdown } from "@/lib/refunds";
import { serviceFeeVisibleToClient } from "@/lib/serviceFee";
import { usePlatformSettings } from "@/store/platformSettings";

/**
 * What comes back, in the order's own money shape: Printing (the returned
 * service fee already inside it), Delivery, Total — Printing + Delivery =
 * Total. The service-fee row explains and carries no amount, exactly as on
 * checkout and the receipt; GRIDGO's cut never appears in pesos.
 */
export function RefundBreakdownCard({ settlement, order }: { settlement: RefundAmounts; order: Order }) {
  const settings = usePlatformSettings((state) => state.settings);
  const breakdown = refundBreakdown(settlement, order);
  const delivered = order.fulfillmentMode !== "pickup";
  // A pick-up order's hub fee comes back in the delivery slot; with none to
  // return, a collected order has no row for it at all.
  const pickupFeeBack = !delivered && breakdown.deliveryMinor > 0;

  return (
    <View className="gap-3">
      <Text className="text-body text-text-secondary">{breakdown.scope}</Text>
      <View className="gg-card">
        <SpecRow label="Printing" value={formatPhp(breakdown.printingMinor)} whole />
        {delivered || pickupFeeBack ? (
          <SpecRow
            label={delivered ? "Delivery" : "Pick-up fee"}
            value={formatPhp(breakdown.deliveryMinor)}
            whole
          />
        ) : null}
        {breakdown.includesFee && serviceFeeVisibleToClient(settings) ? (
          <ServiceFeeRow explainOnly rateBps={order.serviceFeeRateBps ?? null} />
        ) : null}
        <View className="flex-row flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pt-3">
          <Text className="max-w-full text-body-lg text-text-secondary">Refund total</Text>
          <Text className="ml-auto max-w-full text-right text-h3 text-text-primary">{formatPhp(breakdown.totalMinor)}</Text>
        </View>
      </View>
      {breakdown.kept ? <Text className="text-caption text-text-secondary">{breakdown.kept}</Text> : null}
    </View>
  );
}
