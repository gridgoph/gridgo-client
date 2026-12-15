import { Text, View } from "react-native";

import type { Order } from "@/lib/api";
import { bigOrderLine } from "@/lib/bigOrder";
import { heldPaymentView } from "@/lib/heldPayment";

/** The snapshots survive a switch rollback. Small Express panels get the status only. */
export function OrderNotices({ order, compact = false }: { order: Order; compact?: boolean }) {
  const payment = heldPaymentView(order.heldPayment);
  const big = order.bigOrder?.isBigOrder ? order.bigOrder : null;
  if (!payment && !big) return null;
  return (
    <View className={compact ? "gap-1" : "gg-panel gap-2"} accessibilityLiveRegion="polite">
      {payment ? (
        <View className="gap-1">
          <Text className="text-body font-bold text-text-primary">
            {order.heldPayment?.simulated ? "Test order · " : ""}{payment.title}
          </Text>
          {!compact && payment.detail ? <Text className="text-body text-text-secondary">{payment.detail}</Text> : null}
        </View>
      ) : null}
      {big ? (
        <Text className="text-caption font-medium text-text-secondary">
          Big order · {bigOrderLine(big)}
        </Text>
      ) : null}
    </View>
  );
}
