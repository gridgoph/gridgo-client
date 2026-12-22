import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";

import { DeliveryChatConversation } from "@/components/DeliveryChatConversation";
import { EmptyState } from "@/components/EmptyState";
import { Screen } from "@/components/Screen";
import { useOrderChatNavigation } from "@/components/OrderChatState";

/**
 * Messages with the rider on one delivery (gridgo-client#198). Opened from the
 * order screen; `lib/deliveryChat.ts` holds the rules and the words.
 */
export default function DeliveryChatScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const { openOrder, headerEscape } = useOrderChatNavigation(orderId);

  if (!orderId) {
    return (
      <Screen edges={["bottom"]}>
        {headerEscape}
        <View className="gg-page pt-6">
          <EmptyState
            title="No delivery chosen"
            body="Open an order that is out for delivery to message its rider."
            actionLabel="Open Orders"
            onAction={openOrder}
          />
        </View>
      </Screen>
    );
  }

  return (
    <>
      {headerEscape}
      <DeliveryChatConversation key={orderId} orderId={orderId} onOpenOrder={openOrder} />
    </>
  );
}
