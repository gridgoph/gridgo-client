import { OrderHelpRow } from "@/components/OrderHelpRow";
import { QuickActionIcon } from "@/components/QuickActionIcon";
import { shopChatEntry, unreadShopChatNoticeIds, type ShopChatSummary } from "@/lib/shopChat";
import { useNotifications } from "@/store/notifications";

export function useUnreadShopChat(orderId: string) {
  return useNotifications((state) => unreadShopChatNoticeIds(state.items, state.readIds, orderId).length > 0);
}

export function ShopChatRow({ orderId, chat, onPress }: {
  orderId: string;
  chat: ShopChatSummary;
  onPress: () => void;
}) {
  const unread = useUnreadShopChat(orderId);
  return (
    <OrderHelpRow
      {...shopChatEntry(chat, unread)}
      icon={<QuickActionIcon name="start" disabled={false} size={36} />}
      unread={unread}
      onPress={onPress}
    />
  );
}
