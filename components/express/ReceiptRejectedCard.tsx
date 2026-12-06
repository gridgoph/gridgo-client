import { CircleAlert, Receipt } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";

import { useThemeColors } from "@/hooks/useTheme";
import {
  RECEIPT_KEPT,
  RECEIPT_NOT_CONFIRMED,
  rejectionReasonLine,
  resendClosedWords,
  resendWaitLine,
  type ExpressPaymentEntry,
} from "@/lib/expressResend";
import { formatTimelineStamp } from "@/lib/relativeTime";
import type { Order } from "@/lib/api";

/**
 * The order screen's accept-first payment (gridgo-api#573). The receipt form
 * lives on the Express screen, so a payment is always sent through Express
 * Pay, never the ordinary installment route that refuses these orders:
 *
 * - resend: what happened, the reason, the deadline when GRIDGO set one, and
 *   the way to the form;
 * - expired / closed: what happened and Message GRIDGO, with no form;
 * - pay: a first payment still due, finished on the Express screen;
 * - kept: a receipt Operations reconciles by hand, with nothing to do.
 */
export function ReceiptRejectedCard({
  order,
  entry,
  onSend,
  onMessage,
}: {
  order: Pick<Order, "fulfillmentMode" | "state">;
  entry: ExpressPaymentEntry;
  onSend: () => void;
  onMessage: () => void;
}) {
  const colors = useThemeColors();
  if (entry.kind === "pay") {
    return (
      <View className="gg-card gap-3 p-4">
        <View className="flex-row items-start gap-2">
          <Receipt size={20} color={colors.textPrimary} strokeWidth={2} aria-hidden />
          <View className="min-w-0 flex-1 gap-1">
            <Text className="text-body-lg font-bold text-text-primary">Payment due</Text>
            <Text className="text-body text-text-secondary">Pay with QR Ph and send your receipt on the Express screen.</Text>
          </View>
        </View>
        <Pressable onPress={onSend} accessibilityRole="button" className="gg-btn-primary">
          <Text className="text-button text-action-yellow-on">Finish paying</Text>
        </Pressable>
      </View>
    );
  }
  if (entry.kind === "kept") {
    return (
      <View className="gg-card gap-3 p-4">
        <View className="flex-row items-start gap-2" accessible accessibilityLiveRegion="polite">
          <Receipt size={20} color={colors.textPrimary} strokeWidth={2} aria-hidden />
          <View className="min-w-0 flex-1 gap-1">
            <Text className="text-body-lg font-bold text-text-primary">{RECEIPT_KEPT.title}</Text>
            <Text className="text-body text-text-secondary">{RECEIPT_KEPT.line}</Text>
          </View>
        </View>
      </View>
    );
  }
  const { rejection } = entry;
  const closed = entry.kind !== "resend" ? resendClosedWords(rejection) : null;
  return (
    <View className="gg-card gap-3 p-4">
      <View className="flex-row items-start gap-2" accessible accessibilityRole="alert">
        <CircleAlert size={20} color={closed ? colors.warning : colors.error} strokeWidth={2} aria-hidden />
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-body-lg font-bold text-text-primary">{closed?.title ?? "Payment not confirmed"}</Text>
          {closed ? <Text className="text-body text-text-primary">{closed.line}</Text> : (
            <Text className="text-body text-text-primary">{RECEIPT_NOT_CONFIRMED}</Text>
          )}
          {rejection.lateReceiptSent ? null : <Text className="text-body text-text-primary">{rejectionReasonLine(rejection)}</Text>}
        </View>
      </View>
      {closed ? (
        rejection.lateReceiptSent ? null : (
          <Pressable onPress={onMessage} accessibilityRole="button" className="gg-btn-secondary">
            <Text className="text-button text-text-primary">Message GRIDGO</Text>
          </Pressable>
        )
      ) : (
        <>
          <Text className="text-body text-text-secondary">
            {rejection.payBy ? `Send a new receipt before ${formatTimelineStamp(rejection.payBy)}.` : resendWaitLine(order)}
          </Text>
          <Pressable onPress={onSend} accessibilityRole="button" className="gg-btn-primary">
            <Text className="text-button text-action-yellow-on">Send a new receipt</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}
