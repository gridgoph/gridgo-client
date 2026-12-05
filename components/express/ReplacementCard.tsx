import { useRouter } from "expo-router";
import { useState } from "react";
import { Modal, Text, View } from "react-native";

import { FormScreen } from "@/components/FormScreen";
import { QrTopUpForm } from "@/components/QrTopUpForm";
import { SecondaryButton } from "@/components/SecondaryButton";
import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { canReplaceFile, printingLocked, replacementOutcome } from "@/lib/expressReplacement";
import { serverClockKnown } from "@/lib/serverClock";
import { payCountdown } from "@/lib/whoPrints";
import { useChangePayment } from "@/store/checkoutPayment";
import { usePlatformSettings } from "@/store/platformSettings";
import { ReplacementEditor } from "./ReplacementEditor";

type Props = {
  order: api.Order;
  now: number;
  onResult: (result: api.ExpressActionResult) => void;
  refresh: () => void;
};

export function ReplacementCard({ order, now, onResult, refresh }: Props) {
  const router = useRouter();
  const enabled = usePlatformSettings((state) => state.settings?.expressFileReplacementEnabled === true);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const record = order.expressOrder?.fileReplacement;
  const locked = (enabled || !!record) && printingLocked(order);
  const available = canReplaceFile(order, enabled, now);
  const outcome = replacementOutcome(order);
  const payment =
    record?.latest?.shopAnswer === "awaiting_payment" && record.payment?.status === "pending_payment"
      ? record.payment
      : null;
  const clock = payment && serverClockKnown() ? payCountdown(payment.payBy, now) : null;
  const expired = payment && serverClockKnown() && Date.parse(payment.payBy) <= now;
  const change = order.changeRequests?.find((row) => row.id === payment?.changeId);
  const refund = record?.refund;
  const finish = (result: api.ExpressActionResult) => {
    setOpen(false);
    onResult(result);
  };

  if (!available && !outcome && !locked && !refund) return null;
  return (
    <View className="gg-card gap-2">
      {outcome && (
        <Text accessibilityLiveRegion="polite" className="text-body font-bold text-text-primary">
          {outcome}
        </Text>
      )}
      {locked && <Text className="text-body font-medium text-text-primary">Printing started, file locked</Text>}
      {refund && (
        <>
          <Text className="text-body text-text-secondary">
            {refund.simulated ? "Simulated refund" : "Refund"} {refund.status === "paid" ? "completed" : "owed"} ·{" "}
            {api.formatPhp(refund.amountMinor)}
          </Text>
          {refund.status !== "paid" && (
            <Text className="text-caption text-text-secondary">
              You can choose another printer once Operations settles the refund.
            </Text>
          )}
          {!refund.simulated && (
            <SecondaryButton
              label="View refund"
              onPress={() =>
                router.push({
                  pathname: "/order/refund",
                  params: { orderId: order.id, refundId: refund.id },
                })
              }
            />
          )}
        </>
      )}
      {payment && (
        <Text className="text-body text-text-secondary">
          {api.formatPhp(payment.amountMinor)}
          {clock ? ` · ${clock.label}` : ""}
        </Text>
      )}
      {(available || payment) && (
        <SecondaryButton
          label={payment ? (payment.simulated ? "Add sample proof" : "Pay difference") : "Replace file"}
          disabled={!!expired}
          onPress={() => {
            setError(null);
            setOpen(true);
          }}
        />
      )}
      {open && (available || payment) && (
        <Modal visible onRequestClose={() => setOpen(false)} animationType="slide">
          <FormScreen edges={["top", "bottom"]} contentContainerStyle={{ padding: 16, gap: 16 }}>
            <Text className="text-h2 font-bold text-text-primary" accessibilityRole="header">
              {payment ? "Replacement top-up" : "Replace file"}
            </Text>
            {payment ? (
              <>
                <Text className="text-h3 font-bold text-text-primary">
                  Difference · {api.formatPhp(payment.amountMinor)}
                </Text>
                {expired && <Text className="text-body text-text-secondary">The payment window has ended.</Text>}
                {clock && <Text className="text-body text-text-secondary">Pay within {clock.label}</Text>}
                {payment.simulated && (
                  <Text className="text-body text-text-primary">
                    This is a review order. Upload a sample receipt and enter a sample reference.
                  </Text>
                )}
                {!expired && (
                  <QrTopUpForm
                    key={payment.changeId}
                    draft={useChangePayment}
                    draftKey={`${order.id}:${payment.changeId}:${payment.version}`}
                    amountMinor={payment.amountMinor}
                    rejectionReason={change?.rejectionReason}
                    simulated={payment.simulated === true}
                    primary
                    paymentKind="change"
                    afterConfirmed="The shop will then review the replacement."
                    onConflict={refresh}
                    send={async (input, key) => {
                      const change = await api.submitOrderChangePayment(
                        order.id,
                        payment.changeId,
                        { ...input, expectedVersion: payment.version },
                        key,
                      );
                      const express = order.expressOrder!;
                      finish({
                        orderId: order.id,
                        state: order.state,
                        expressOrder: {
                          ...express,
                          fileReplacement: {
                            ...record!,
                            payment: { ...payment, status: change.status, version: change.version },
                          },
                        },
                      });
                    }}
                  />
                )}
                <SecondaryButton
                  label="Cancel top-up and keep original"
                  disabled={closing}
                  onPress={async () => {
                    setClosing(true);
                    try {
                      finish(await api.cancelExpressReplacementPayment(order.id, payment.id));
                    } catch (failure) {
                      setError(userFacingError(failure, "The top-up could not be closed."));
                      refresh();
                    } finally {
                      setClosing(false);
                    }
                  }}
                />
              </>
            ) : (
              <ReplacementEditor order={order} onResult={finish} refresh={refresh} />
            )}
            {error && (
              <Text accessibilityRole="alert" className="text-body text-error">
                {error}
              </Text>
            )}
            <SecondaryButton label="Back to order" onPress={() => setOpen(false)} />
          </FormScreen>
        </Modal>
      )}
    </View>
  );
}
