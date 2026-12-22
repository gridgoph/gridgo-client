import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import { ErrorState } from "@/components/ErrorState";
import { useShopFacts } from "@/components/express/PickupPinScreens";
import { OrderTrackerView } from "@/components/OrderTrackerView";
import { Screen } from "@/components/Screen";
import { SkeletonLine, SkeletonPill } from "@/components/Skeleton";
import { useAppActive } from "@/hooks/useAppActive";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useServerNow } from "@/hooks/useVoucherClock";
import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { pinStage, trackerOf, trackerProductLine, usesPickupPin, withRide } from "@/lib/orderTracker";
import { voucherCashBlocked } from "@/lib/voucherCashBlocked";

const POLL_MS = 15000;

/**
 * The live tracker for any order (report 83C6494A, screen 2.8), opened from
 * Track order. GRIDGO's realtime invalidations refresh it; a slow poll covers
 * a missed one while the shop is still working.
 */
export default function OrderTrackerRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [order, setOrder] = useState<api.Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useServerNow(30_000);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setOrder(await api.getOrder(id));
      setError(null);
    } catch (failure) {
      setError(userFacingError(failure, "This order did not load. Try again."));
    }
  }, [id]);

  useLiveRefresh(["orders", "dispatch"], load, { refreshOnFocus: false });
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  const foreground = useAppActive();
  const tracker = trackerOf(order);
  const finished = !tracker || ["picked_up", "delivered", "cancelled"].includes(tracker.status);
  useEffect(() => {
    if (finished || !foreground) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [finished, foreground, load]);

  const title = "Track order";
  if (error && !order) {
    return (
      <Screen edges={["bottom"]}>
        <Stack.Screen options={{ title }} />
        <View className="gg-page pt-6">
          <ErrorState label="Order not loaded" body={error} onRetry={() => void load()} />
        </View>
      </Screen>
    );
  }
  if (!order) {
    return (
      <Screen edges={["bottom"]}>
        <Stack.Screen options={{ title }} />
        <View className="gg-page gap-3 pt-6" accessibilityRole="progressbar" accessibilityLabel="Loading the tracker">
          <SkeletonPill width="w-32" />
          <SkeletonLine width="w-1/2" height="h-10" />
          <SkeletonLine width="w-3/4" height="h-5" />
        </View>
      </Screen>
    );
  }
  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen options={{ title }} />
      <TrackerBody order={order} now={now} onRetry={() => void load()} />
    </Screen>
  );
}

function TrackerBody({ order, now, onRetry }: { order: api.Order; now: number; onRetry: () => void }) {
  const router = useRouter();
  const shop = useShopFacts(order);
  const tracker = trackerOf(order);
  if (!tracker) {
    return (
      <View className="gg-page pt-6">
        <ErrorState
          label="No tracker yet"
          body="The tracker starts once a shop has your order."
          onRetry={onRetry}
        />
      </View>
    );
  }
  const express = Boolean(order.expressOrder);
  const shopName = express && shop.name !== "the shop" ? shop.name : null;
  const distance = express && !shop.home ? (shop.card?.distanceMeters ?? null) : null;
  const blocked = voucherCashBlocked(order);
  // The PIN lives on the order's own screen, and only exists after I'm on my way.
  const stage = pinStage(order);
  const openPin = () => router.dismissTo({ pathname: "/express/order/[id]", params: { id: order.id } });
  const pinAction =
    stage === "ready"
      ? { hint: "Tell the shop you’re on your way to get your PIN", label: "Get your PIN", onPress: openPin }
      : stage === "on_my_way"
        ? { hint: "Show your PIN at the counter", label: "Show your PIN", onPress: openPin }
        : null;
  return (
    <OrderTrackerView
      orderId={order.id}
      tracker={withRide(tracker, order)}
      productLine={trackerProductLine(order, express ? { name: shopName, distanceMeters: distance } : null)}
      delivery={order.fulfillmentMode === "delivery"}
      shop={shopName}
      pin={usesPickupPin(order) && !blocked}
      pinAction={pinAction}
      cashBlockedMessage={blocked?.message ?? null}
      now={now}
    />
  );
}
