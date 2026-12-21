import { OrderHelpRow } from "@/components/OrderHelpRow";
import { QuickActionIcon } from "@/components/QuickActionIcon";
import { deliveryChatEntry, type DeliveryChatSummary } from "@/lib/deliveryChat";

export function DeliveryChatRow({ chat, onPress }: {
  chat: DeliveryChatSummary;
  onPress: () => void;
}) {
  return (
    <OrderHelpRow
      {...deliveryChatEntry(chat)}
      icon={<QuickActionIcon name="track" disabled={false} size={36} />}
      onPress={onPress}
    />
  );
}
