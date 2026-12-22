import { ChevronLeft } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { EmptyState } from "@/components/EmptyState";
import { shopOf } from "@/components/express/AcceptFirstScreen";
import { ExpressChat } from "@/components/express/ExpressChat";
import { Screen } from "@/components/Screen";
import { ShopChatConversation } from "@/components/ShopChatConversation";
import { SkeletonBlock } from "@/components/Skeleton";
import { useAppActive } from "@/hooks/useAppActive";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useThemeColors } from "@/hooks/useTheme";
import { useServerNow } from "@/hooks/useVoucherClock";
import * as api from "@/lib/api";
import { acceptFirstStage } from "@/lib/acceptFirst";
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

  return <ChatFor key={orderId} orderId={orderId} headerEscape={headerEscape} onOpenOrder={openOrder} />;
}

/** How often the order is read while a price discussion or its no-deal choice is on (14BC3220). */
const DISCUSSION_READ_MS = 5_000;
const ORDER_READ_MS = 10_000;

/**
 * Reads the order to choose the chat: Express, or the regular conversation.
 * While a price discussion runs it is read on focus, on live updates and
 * every few seconds, and the chat's Agree and no-deal choices wait until a
 * read since this screen came into focus has confirmed where it stands.
 */
function ChatFor({
  orderId,
  headerEscape,
  onOpenOrder,
}: {
  orderId: string;
  headerEscape: ReactNode;
  onOpenOrder: () => void;
}) {
  const router = useRouter();
  const [order, setOrder] = useState<api.Order | null | "failed">(null);
  const [fresh, setFresh] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const known = useExpressShops((state) => state.shops);
  const requestId = order && order !== "failed" ? (order.expressOrder?.request?.requestId ?? order.id) : null;
  const context = useExpressRequest((state) => (requestId ? (state.requests[requestId] ?? null) : null));
  const sequence = useRef(0);
  const now = useServerNow(1000);
  // Opened from Orders or Alerts there is no shop card on this phone: GRIDGO's own hours say "Open now".
  const supplierId = order && order !== "failed" ? (order.supplierId ?? order.expressOrder?.currentSupplierId ?? null) : null;
  const cardKnown = supplierId ? !!context?.cards.some((card) => card.supplierId === supplierId) : true;
  const [hours, setHours] = useState<{ id: string; open: boolean } | null>(null);
  useEffect(() => {
    if (!supplierId || cardKnown) return;
    let live = true;
    api
      .getCatalogShop(supplierId)
      .then((board) => {
        if (live) setHours({ id: supplierId, open: board.hours?.isOpenNow === true });
      })
      // A home printer has no public board; the header simply says nothing.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [supplierId, cardKnown]);

  const read = useCallback(async () => {
    const current = ++sequence.current;
    try {
      const value = await api.getOrder(orderId);
      if (current !== sequence.current) return;
      setOrder(value);
      setFresh(true);
      setReadFailed(false);
    } catch {
      if (current !== sequence.current) return;
      setOrder((previous) => previous ?? "failed");
      // A failed refresh unconfirms the last one: Agree and the choices wait again, with Try again.
      setFresh(false);
      setReadFailed(true);
    }
  }, [orderId]);

  useLiveRefresh(["orders"], read, { refreshOnFocus: false });

  const live = order && order !== "failed" ? order : null;
  const stage = live?.expressOrder ? acceptFirstStage(live, now) : "later";
  const discussing = stage === "discussing" || stage === "discussion_choice";

  const foreground = useAppActive();
  // Each focus starts unconfirmed: a price card may have closed while the client was away.
  useFocusEffect(
    useCallback(() => {
      if (!foreground) return;
      setFresh(false);
      void read();
      const timer = setInterval(() => void read(), discussing ? DISCUSSION_READ_MS : ORDER_READ_MS);
      return () => {
        sequence.current++;
        clearInterval(timer);
      };
    }, [foreground, read, discussing]),
  );

  // GRIDGO moved the request to another shop while the chat was open: its waiting screen leads.
  const nextId = live?.expressOrder?.request?.nextOrderId ?? live?.expressOrder?.reroute?.nextOrderId ?? null;
  // Back to this order's own screen (popped to, or put in the chat's place); it follows the move once, on top.
  const liveId = live?.id ?? null;
  useEffect(() => {
    if (stage === "follow" && nextId && liveId) router.dismissTo({ pathname: "/express/order/[id]", params: { id: liveId } });
  }, [stage, nextId, liveId, router]);

  const adopt = useCallback(
    (result: api.ExpressActionResult) => {
      if (!live) return;
      // Moved to another shop, or agreed and now the client's to pay: this order's own screen leads.
      // It is popped to when it sits under the chat (else put in the chat's place), re-reads on focus,
      // and follows a move itself, so the stack never keeps a stale attempt.
      if (result.orderId !== live.id || result.state === "awaiting_initial_payment") {
        router.dismissTo({ pathname: "/express/order/[id]", params: { id: live.id } });
        return;
      }
      setOrder({ ...live, state: result.state, expressOrder: result.expressOrder });
      void read();
    },
    [live, router, read],
  );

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
          openNow={shop.card ? shop.card.isOpenNow === true : hours?.id === supplierId && hours.open}
          orderFresh={fresh}
          orderReadFailed={readFailed}
          onReadOrder={() => void read()}
          onOrderResult={adopt}
          place={context?.place ?? null}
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
