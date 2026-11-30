import { ChevronLeft } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";

import { EmptyState } from "@/components/EmptyState";
import { shopOf } from "@/components/express/AcceptFirstScreen";
import { ExpressChat } from "@/components/express/ExpressChat";
import { Screen } from "@/components/Screen";
import { ShopChatConversation } from "@/components/ShopChatConversation";
import { SkeletonBlock } from "@/components/Skeleton";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { useExpressRequest } from "@/store/expressRequest";
import { useExpressShops } from "@/store/expressShops";

/**
 * The masked conversation with the print shop on one order (gridgo-client#246).
 * Opened from the order screen or a message notice; `lib/shopChat.ts` holds the
 * rules and the words. An Express order gets its own chat
 * (`components/express/ExpressChat.tsx`, report 2F969819): it opens once the
 * order is sent and names who at the shop replied.
 */
export default function ShopChatScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const router = useRouter();
  const colors = useThemeColors();

  const openOrder = () => {
    if (router.canGoBack()) router.back();
    else if (orderId) router.replace(`/order/${orderId}`);
    else router.replace("/(tabs)/orders");
  };

  // Reached by a deep link there is nothing behind it to go back to.
  const headerEscape = !router.canGoBack() ? (
    <Stack.Screen
      options={{
        headerLeft: () => (
          <Pressable
            onPress={openOrder}
            accessibilityRole="button"
            accessibilityLabel="Back to the order"
            hitSlop={12}
            className="flex-row items-center gap-1 pr-3"
          >
            <ChevronLeft size={24} color={colors.textPrimary} strokeWidth={2} />
            <Text className="text-body-lg text-text-primary">Order</Text>
          </Pressable>
        ),
      }}
    />
  ) : null;

  if (!orderId) {
    return (
      <Screen edges={["bottom"]}>
        {headerEscape}
        <View className="gg-page pt-6">
          <EmptyState
            title="No order chosen"
            body="Open an order to message its print shop."
            actionLabel="Open Orders"
            onAction={openOrder}
          />
        </View>
      </Screen>
    );
  }

  return <ChatFor orderId={orderId} headerEscape={headerEscape} onOpenOrder={openOrder} />;
}

/** Reads the order once to choose the chat: Express, or the regular conversation. */
function ChatFor({
  orderId,
  headerEscape,
  onOpenOrder,
}: {
  orderId: string;
  headerEscape: ReactNode;
  onOpenOrder: () => void;
}) {
  const [order, setOrder] = useState<api.Order | null | "failed">(null);
  const known = useExpressShops((state) => state.shops);
  const requestId = order && order !== "failed" ? (order.expressOrder?.request?.requestId ?? order.id) : null;
  const context = useExpressRequest((state) => (requestId ? (state.requests[requestId] ?? null) : null));

  // A changed order (a reroute, the shop accepting) is read again by the Express chat's own polls.
  useEffect(() => {
    let alive = true;
    const read = () =>
      Promise.resolve()
        .then(() => api.getOrder(orderId))
        .then((value) => alive && setOrder(value))
        .catch(() => alive && setOrder((current) => current ?? "failed"));
    void read();
    const timer = setInterval(read, 10_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [orderId]);

  if (order === null) {
    return (
      <Screen edges={["bottom"]}>
        {headerEscape}
        <View className="gap-3 px-4 pt-4">
          <SkeletonBlock className="h-14 rounded-card" />
          <SkeletonBlock className="h-14 w-2/3 self-end rounded-card" />
        </View>
      </Screen>
    );
  }

  if (order !== "failed" && order.orderType === "express" && order.expressOrder) {
    const shop = shopOf(order.supplierId ?? order.expressOrder.currentSupplierId, context, known, order);
    return (
      <>
        {headerEscape}
        <ExpressChat
          order={order}
          onBack={onOpenOrder}
          knownName={shop.home ? "Home printer" : shop.name === "the shop" ? null : shop.name}
          openNow={shop.card?.isOpenNow === true}
        />
      </>
    );
  }

  return (
    <>
      {headerEscape}
      <ShopChatConversation orderId={orderId} onOpenOrder={onOpenOrder} />
    </>
  );
}
