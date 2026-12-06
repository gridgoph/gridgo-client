import { Stack, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { FormScreen } from "@/components/FormScreen";
import { RefundOrderCard } from "@/components/refund/RefundOrderCard";
import { ShopRecoveryCard } from "@/components/ShopRecoveryCard";
import type { Order, Refund } from "@/lib/api";
import { shopRecoveryView } from "@/lib/shopRecovery";

/**
 * The refund a shop recovery handed over to, once the client chose it: the
 * recovery itself then has nothing left to decide (`shopRecoveryView` is null).
 */
function recoveryRefund(order: Order, refunds: Refund[] | null): Refund | null {
  const recovery = order.shopRecovery;
  if (recovery?.status !== "refund_requested" || !recovery.refundRequestId) return null;
  return refunds?.find((refund) => refund.id === recovery.refundRequestId) ?? null;
}

/** Whether the shop's cancel (or a move) holds this Express order: the recovery takes the whole screen. */
export function expressShopRecoveryHeld(order: Order, refunds: Refund[] | null): boolean {
  return shopRecoveryView(order) != null || recoveryRefund(order, refunds) != null;
}

/**
 * The shop could not take an Express order, or GRIDGO moved it (finding N1).
 * The accept-first panels and the tracker would keep saying the shop is
 * printing, so this replaces them with the order page's own recovery card —
 * the same wording, choices and calls (gridgo-supplier#102) — and, once a
 * refund is chosen, the order page's refund card. Drawn from the order read
 * the Express screen already makes.
 */
export function ExpressShopRecovery({
  order,
  refunds,
  onChanged,
  onDetails,
  headerEscape,
}: {
  order: Order;
  refunds: Refund[] | null;
  onChanged: () => void;
  onDetails: () => void;
  headerEscape: ReactNode;
}) {
  const router = useRouter();
  const view = shopRecoveryView(order);
  const refund = view ? null : recoveryRefund(order, refunds);
  return (
    <View className="flex-1 bg-canvas">
      <Stack.Screen options={{ title: "Express order" }} />
      {headerEscape}
      {/* FormScreen: paying the rest for a dearer shop asks for a reference here. */}
      <FormScreen contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 24 }}>
        {view ? (
          <ShopRecoveryCard order={order} view={view} onChanged={onChanged} />
        ) : refund ? (
          <RefundOrderCard
            refund={refund}
            order={order}
            onOpen={() => router.push({ pathname: "/order/refund", params: { orderId: order.id, refundId: refund.id } })}
          />
        ) : null}
        <Pressable onPress={onDetails} accessibilityRole="link" className="min-h-11 items-center justify-center">
          <Text className="text-body text-text-secondary underline">Order details</Text>
        </Pressable>
      </FormScreen>
    </View>
  );
}
