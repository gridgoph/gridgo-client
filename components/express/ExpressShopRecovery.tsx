import { Stack, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { OrderNotices } from "@/components/OrderNotices";
import { FormScreen } from "@/components/FormScreen";
import type { TopUpSettingsSource } from "@/components/QrTopUpForm";
import { RefundOrderCard } from "@/components/refund/RefundOrderCard";
import { SecondaryButton } from "@/components/SecondaryButton";
import { ShopRecoveryCard } from "@/components/ShopRecoveryCard";
import type { Order, Refund } from "@/lib/api";
import { heldRefund } from "@/lib/heldPayment";
import { currentRefund } from "@/lib/refunds";
import { shopRecoveryRefundId, shopRecoveryView } from "@/lib/shopRecovery";

/**
 * Whether the shop's cancel (or a move) holds this Express order: a choice to
 * make, or the refund chosen from it, open or sent. Read from the order alone,
 * so a slow or failed refund list never lets the tracker show through.
 */
export function expressShopRecoveryHeld(order: Order): boolean {
  // File replacement refunds keep their own resend / map path after settlement.
  if (heldRefund(order) && !order.expressOrder?.fileReplacement?.refund) return true;
  return shopRecoveryView(order) != null || shopRecoveryRefundId(order) != null;
}

/**
 * The shop could not take an Express order, or GRIDGO moved it (finding N1).
 * The accept-first panels and the tracker would keep saying the shop is
 * printing, so this replaces them with the order page's own recovery card —
 * the same wording, choices and calls (gridgo-supplier#102) — and, once a
 * refund is chosen, the order page's refund card, through to the refund being
 * sent. Drawn from the reads the Express screen already makes.
 */
export function ExpressShopRecovery({
  order,
  refunds,
  settingsSource,
  onChanged,
  onDetails,
  headerEscape,
}: {
  order: Order;
  refunds: Refund[] | null;
  settingsSource: TopUpSettingsSource;
  onChanged: () => void;
  onDetails: () => void;
  headerEscape: ReactNode;
}) {
  const router = useRouter();
  const view = heldRefund(order) ? null : shopRecoveryView(order);
  const refundId = view ? null : shopRecoveryRefundId(order) ?? currentRefund(refunds)?.id;
  const refund = refundId ? (refunds?.find((row) => row.id === refundId) ?? null) : null;
  const openRefund = () => router.push({ pathname: "/order/refund", params: { orderId: order.id, refundId: refundId ?? "" } });
  return (
    <View className="flex-1 bg-canvas">
      <Stack.Screen options={{ title: "Express order" }} />
      {headerEscape}
      {/* FormScreen: paying the rest for a dearer shop asks for a reference here. */}
      <FormScreen contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 24 }}>
        <OrderNotices order={order} />
        {view ? (
          <ShopRecoveryCard order={order} view={view} onChanged={onChanged} settingsSource={settingsSource} />
        ) : refund ? (
          <RefundOrderCard refund={refund} order={order} onOpen={openRefund} />
        ) : refundId ? (
          // The refund list is still loading or did not load: the order already names the refund.
          <SecondaryButton label="View refund" onPress={openRefund} />
        ) : null}
        <Pressable onPress={onDetails} accessibilityRole="link" className="min-h-11 items-center justify-center">
          <Text className="text-body text-text-secondary underline">Order details</Text>
        </Pressable>
      </FormScreen>
    </View>
  );
}
