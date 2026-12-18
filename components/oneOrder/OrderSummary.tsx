import { Stack, useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";
import type { Order } from "@/lib/api";
import { isJobComplete } from "@/lib/jobComplete";
import { counterPay, stepDetail, stepTitle, trackerOf, usesPickupPin } from "@/lib/orderTracker";
import { pinPesos } from "@/lib/printerMap";
import { serverNow } from "@/lib/serverClock";
import { dateWords } from "@/lib/serviceOrder";
import { shopChatOf, shopChatRoute } from "@/lib/shopChat";
import { VOUCHER_CASH_ON_HOLD, voucherCashBlocked } from "@/lib/voucherCashBlocked";
import { Label } from "./Controls";

export function OrderSummary({ order, request, otp }: { order: Order; request: string; otp?: string }) {
  const router = useRouter();
  const tracker = trackerOf(order);
  const delivery = order.fulfillmentMode === "delivery";
  const done = isJobComplete(order.state);
  const express = order.expressOrder;
  // Cannot be paid in cash: no code, no PIN hint, no cash line, only GRIDGO's message.
  const blocked = voucherCashBlocked(order);
  const code = !delivery && !done && !blocked && (express ?
    express.status === "ready" && !express.handedOver && (usesPickupPin(order) ? express.pickupPin : express.pickupCode)
    : order.state === "awaiting_collection" && otp);
  const steps = tracker?.steps.filter(s => s.key !== "accepted" || s.status === "current") ?? [];
  const cash = express && counterPay(order).cash;
  const amount = express?.money?.totalMinor ?? order.totalMinor;
  const chat = shopChatOf(order);
  const now = serverNow().getTime();
  return (
    <View className="gap-5">
      <Stack.Screen options={{ title: "Your order" }} />
      {!!code && <View className="items-center rounded-card bg-surface-variant p-4">
        <Text className="text-caption text-text-secondary">Pickup code</Text>
        <Text accessibilityLabel={code.split("").join(" ")} style={{ fontSize: 42, letterSpacing: 6 }} className="text-center font-bold text-rating-ink">{code}</Text>
        <Text className="text-center text-caption text-text-secondary">{express ? order.shopName : "GRIDGO Office"}</Text>
      </View>}
      {steps.length > 0 && <View className="gap-2">
        <Label>Track your order</Label>
        <View>
          {steps.map((s, i) => {
            // Cannot be paid in cash: the printed job waits for GRIDGO, never "Ready for pick up".
            const held = !!blocked && s.key === "ready" && s.status !== "upcoming";
            const lit = !held && (s.status === "current" || s.status === "done");
            const label = held ? VOUCHER_CASH_ON_HOLD : s.key === "sent" ? "Order placed" : !delivery && s.key === "ready" ? "Ready for pick up" :
              s.key === (delivery ? "delivered" : "picked_up") ? "Done" : stepTitle(s, { delivery, shop: null });
            const line = held ? null : s.key === "sent" && amount != null ? pinPesos(amount) + (cash ? " · cash on counter at pickup" : "") :
              s.key === "ready" && code ? "Show your code at the counter" : stepDetail(s, { pin: false, now });
            return (
              <View key={s.key} className="flex-row gap-3" accessible accessibilityLabel={[label, held ? "on hold" : s.status, line].filter(Boolean).join(", ")}>
                <View className="items-center">
                  <View className={held ? "h-5 w-5 rounded-pill border-2 border-warning bg-surface" : lit ? "h-5 w-5 rounded-pill bg-action-yellow" : "h-5 w-5 rounded-pill bg-outline"} testID={held ? `summary-held-${s.key}` : undefined} />
                  {i < steps.length - 1 && <View className={s.status === "done" ? "w-0.5 flex-1 bg-action-yellow" : "w-0.5 flex-1 bg-outline"} />}
                </View>
                <View className="min-h-12 flex-1 pb-3">
                  <Text className={lit || held ? "text-body-lg font-bold text-text-primary" : "text-body-lg font-bold text-text-muted"}>{label}</Text>
                  {!!line && <Text className="text-caption text-text-secondary">{line}</Text>}
                </View>
              </View>
            );
          })}
        </View>
      </View>}
      {!done && !!tracker && <View className="gap-1 rounded-card bg-surface-variant p-4">
        <Text className="text-body font-bold text-text-primary">{blocked ? "This order cannot be paid in cash" : "Get your order, save time"}</Text>
        <Text className="text-caption text-text-secondary">
          {blocked ? blocked.message :
            usesPickupPin(order) && !code && !express?.handedOver ? "Your PIN appears after you tap “I’m on my way”." :
            tracker.readyBy && !code && Date.parse(tracker.readyBy) > now ? "Ready " + dateWords(tracker.readyBy, true) : "When it’s done, rate the shop and reorder in one tap."}
        </Text>
      </View>}
      {done && <Pressable accessibilityRole="button" className="gg-btn-secondary"
        onPress={() => router.push({ pathname: "/services", params: { requestId: request, one: "1", repeat: order.id } })}>
        <Text className="text-button text-text-primary">Reorder</Text>
      </Pressable>}
      {express && chat?.status === "open" && <Pressable accessibilityRole="button" className="gg-btn-secondary rounded-pill"
        onPress={() => router.push(shopChatRoute(order.id))}>
        <Text className="text-button text-text-primary">Message {order.shopName || "the shop"}</Text>
      </Pressable>}
    </View>
  );
}
