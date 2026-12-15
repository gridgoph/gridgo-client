import { useRouter } from "expo-router";
import { Text, View } from "react-native";

import { RefundStageRail } from "@/components/refund/RefundStageRail";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusChip } from "@/components/StatusChip";
import { shopFailureRefundView } from "@/lib/heldPayment";
import type { Order, Refund } from "@/lib/api";
import { replacementRefundView } from "@/lib/expressReplacement";
import { canReplaceDestination, isDeliveryCredit, refundEntryNote, refundHeadline, refundMeta, type RefundEntry } from "@/lib/refunds";

/**
 * Where this order's refund stands, on the order itself.
 *
 * An open refund is the whole action zone. For an automatic refund the
 * client can provide the missing receiving QR directly from here.
 */
export function RefundOrderCard({ refund, order, onOpen }: { refund: Refund; order?: Order | null; onOpen: () => void }) {
  const router = useRouter();
  const meta = refundMeta(refund);
  // A refund GRIDGO raised for a refused file replacement reads as that, never as the client's request.
  const replacement = replacementRefundView(order, refund);
  const failure = shopFailureRefundView(order, refund);
  const { headline, detail } = replacement?.copy ?? failure?.copy ?? refundHeadline(refund);
  const credit = isDeliveryCredit(refund);
  const addQr = failure && !failure.noCash && !refund.destination && canReplaceDestination(refund);
  return (
    <View className="gg-card gap-4">
      <View className="gap-2">
        <View className="flex-row">
          <StatusChip tone={meta.tone} label={meta.label} icon={meta.icon} />
        </View>
        <Text className="text-h3 text-text-primary">{headline}</Text>
        <Text className="text-body text-text-secondary">{detail}</Text>
      </View>
      {(replacement ?? failure)?.showRail === false ? null : <RefundStageRail status={refund.status} />}
      {addQr ? (
        <SecondaryButton
          label="Add receiving QR"
          onPress={() => router.push({
            pathname: "/order/refund-account",
            params: { orderId: refund.orderId, refundId: refund.id },
          })}
        />
      ) : null}
      <SecondaryButton
        label={credit ? (refund.destination ? "View credit" : "Add receiving QR") : "View refund"}
        onPress={onOpen}
      />
    </View>
  );
}

/**
 * "Request a refund", only when the platform would take one, with the time
 * limit said up front rather than discovered in a refusal.
 */
export function RefundEntryRow({
  entry,
  onRequest,
}: {
  entry: Extract<RefundEntry, { kind: "eligible" }>;
  onRequest: () => void;
}) {
  return (
    <View className="gg-panel gap-3">
      <View className="gap-1">
        <Text className="text-body-lg font-medium text-text-primary">Need to cancel, or is something wrong?</Text>
        <Text className="text-caption text-text-muted">{refundEntryNote(entry)}</Text>
      </View>
      <SecondaryButton label="Request a refund" onPress={onRequest} />
    </View>
  );
}
