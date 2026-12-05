import { useRouter } from "expo-router";
import { Lock } from "lucide-react-native";
import { useState } from "react";
import { Modal, Text, View } from "react-native";

import { CountdownRing } from "@/components/express/AcceptFirstParts";
import { FormScreen } from "@/components/FormScreen";
import { PrimaryButton } from "@/components/PrimaryButton";
import { QrTopUpForm } from "@/components/QrTopUpForm";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusChip } from "@/components/StatusChip";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { clockFraction, clockLabel } from "@/lib/acceptFirst";
import { userFacingError } from "@/lib/copy";
import {
  canReplaceFile,
  changesLeftLine,
  noCashRefund,
  pendingRefusalLine,
  printingLocked,
  replacementOutcome,
  voucherRemedyLine,
} from "@/lib/expressReplacement";
import { serverClockKnown } from "@/lib/serverClock";
import { payCountdown } from "@/lib/whoPrints";
import { useChangePayment } from "@/store/checkoutPayment";
import { ReplacementEditor } from "./ReplacementEditor";

type Props = {
  order: api.Order;
  now: number;
  enabled: boolean;
  onDisabled: () => void;
  onResult: (result: api.ExpressActionResult) => void;
  refresh: () => void;
  /** Inside another panel (the Pay sheet): no card of its own (finding 12). */
  plain?: boolean;
  /** The order screen's own refund read; the card never reads refunds itself. */
  refunds?: api.Refund[] | null;
};

export function ReplacementCard({ order, now, enabled, onDisabled, onResult, refresh, plain = false, refunds = null }: Props) {
  const router = useRouter();
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const record = order.expressOrder?.fileReplacement;
  // Only an order with replacement history says its file is locked (finding 13).
  const locked = !!record && printingLocked(order);
  const available = canReplaceFile(order, enabled, now);
  const outcome = locked ? null : replacementOutcome(order);
  const pending = record?.pending ?? null;
  const payment =
    record?.latest?.shopAnswer === "awaiting_payment" && record.payment?.status === "pending_payment"
      ? record.payment
      : null;
  const clock = payment && serverClockKnown() ? payCountdown(payment.payBy, now) : null;
  const expired = payment && serverClockKnown() && Date.parse(payment.payBy) <= now;
  const change = order.changeRequests?.find((row) => row.id === payment?.changeId);
  const rejected = payment && change?.rejectionReason ? change.rejectionReason : null;
  const refund = record?.refund;
  // Derived on every parent read, so a QR added on another screen clears the ask (review finding 2).
  const liveRefund = refund && !refund.simulated ? (refunds?.find((row) => row.id === refund.id) ?? null) : null;
  // A voucher-only order: nothing to return in cash, and no QR to ask for (review finding 1).
  const noCash = !!refund && !refund.simulated && (noCashRefund(liveRefund) || refund.amountMinor === 0);
  // Operations cannot send anything until the client adds a receiving QR (finding 9).
  const needsQr = !!liveRefund && !noCash && refund?.status !== "paid" && !liveRefund.destination;
  // Without a record the API has not sent a count yet, and the order still has both changes.
  const changesLeft = record?.changesLeft ?? 2;
  const showRule = enabled && !locked && !pending && !payment && !refund && (available || changesLeft === 0);
  const openRefund = (pathname: "/order/refund" | "/order/refund-account") =>
    router.push({ pathname, params: { orderId: order.id, refundId: refund!.id } });
  const finish = (result: api.ExpressActionResult) => {
    setOpen(false);
    onResult(result);
  };

  if (!available && !outcome && !locked && !refund && !showRule) return null;
  return (
    <View className={plain ? "gap-2" : "gg-card gap-2"}>
      {outcome && (
        <Text accessibilityLiveRegion="polite" className="text-body font-bold text-text-primary">
          {outcome}
        </Text>
      )}
      {pending && (
        <View className="flex-row items-center gap-4">
          <CountdownRing
            label={clockLabel(pending.answerBy, now) ?? "0:00"}
            fraction={clockFraction(pending.answerBy, 60, now)}
          />
          <Text className="min-w-0 flex-1 text-body text-text-secondary">{pendingRefusalLine}</Text>
        </View>
      )}
      {locked && (
        <View className="flex-row items-center gap-2">
          <Lock size={18} color={colors.textPrimary} strokeWidth={2} aria-hidden />
          <Text className="min-w-0 flex-1 text-body font-medium text-text-primary">
            File locked. Printing has started.
          </Text>
        </View>
      )}
      {refund && (
        <>
          {noCash ? (
            <Text className="text-body text-text-secondary">
              {refund.status === "paid" ? "Voucher remedy completed. No money was sent." : voucherRemedyLine}
            </Text>
          ) : (
            <Text className="text-body text-text-secondary">
              {refund.simulated ? "Simulated refund" : "Refund"} {refund.status === "paid" ? "completed" : "owed"} ·{" "}
              {api.formatPhp(refund.amountMinor)}
            </Text>
          )}
          {noCash ? null : refund.status !== "paid" && needsQr ? (
            <>
              <Text className="text-body text-text-primary">
                Add your receiving QR so GRIDGO can return {api.formatPhp(refund.amountMinor)}.
              </Text>
              <PrimaryButton label="Add receiving QR" onPress={() => openRefund("/order/refund-account")} />
            </>
          ) : refund.status !== "paid" ? (
            <Text className="text-caption text-text-secondary">
              You can choose another printer once Operations sends the refund.
            </Text>
          ) : null}
          {!refund.simulated && <SecondaryButton label="View refund" onPress={() => openRefund("/order/refund")} />}
        </>
      )}
      {payment && (
        <Text className="text-body text-text-primary">
          Pay {api.formatPhp(payment.amountMinor)}
          {clock ? ` within ${clock.label}` : ""}
        </Text>
      )}
      {rejected && (
        <View className="gap-1">
          <View className="flex-row">
            <StatusChip tone="error" label="Payment not confirmed" icon="circle-x" />
          </View>
          <Text className="text-body text-text-secondary">{rejected}</Text>
        </View>
      )}
      {showRule && <Text className="text-caption text-text-secondary">{changesLeftLine(changesLeft)}</Text>}
      {(available || payment) && (
        <SecondaryButton
          label={
            payment
              ? rejected
                ? payment.simulated
                  ? "Send a new sample receipt"
                  : "Send a new receipt"
                : payment.simulated
                  ? "Add sample proof"
                  : "Pay difference"
              : "Replace file"
          }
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
                <Text className="text-body text-text-secondary">
                  Once Operations confirms it, the shop has 1 minute to accept your new file. If it refuses or
                  doesn&apos;t answer, this order is cancelled and everything you paid is refunded.
                </Text>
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
              <ReplacementEditor order={order} onResult={finish} refresh={refresh} onDisabled={() => {
                setOpen(false);
                onDisabled();
              }} />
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
