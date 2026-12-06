import { CircleAlert } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";

import { useThemeColors } from "@/hooks/useTheme";
import { RECEIPT_NOT_CONFIRMED, rejectionReasonLine, resendWaitLine, type ReceiptRejection } from "@/lib/expressResend";
import { formatTimelineStamp } from "@/lib/relativeTime";
import type { Order } from "@/lib/api";

/**
 * The order screen's ask after Operations rejected an Express QR receipt
 * (gridgo-api#573): what happened, the reason, the deadline when GRIDGO set
 * one, and the way to the receipt form on the Express screen. The form lives
 * there, so a new receipt is sent exactly as the first one was.
 */
export function ReceiptRejectedCard({
  order,
  rejection,
  onSend,
}: {
  order: Pick<Order, "fulfillmentMode">;
  rejection: ReceiptRejection;
  onSend: () => void;
}) {
  const colors = useThemeColors();
  return (
    <View className="gg-card gap-3 p-4">
      <View className="flex-row items-start gap-2" accessible accessibilityRole="alert">
        <CircleAlert size={20} color={colors.error} strokeWidth={2} aria-hidden />
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-body-lg font-bold text-text-primary">Payment not confirmed</Text>
          <Text className="text-body text-text-primary">{RECEIPT_NOT_CONFIRMED}</Text>
          <Text className="text-body text-text-primary">{rejectionReasonLine(rejection)}</Text>
        </View>
      </View>
      <Text className="text-body text-text-secondary">
        {rejection.payBy
          ? `Send a new receipt before ${formatTimelineStamp(rejection.payBy)}, or the shop lets your slot go.`
          : resendWaitLine(order)}
      </Text>
      <Pressable onPress={onSend} accessibilityRole="button" className="gg-btn-primary">
        <Text className="text-button text-action-yellow-on">Send a new receipt</Text>
      </Pressable>
    </View>
  );
}
