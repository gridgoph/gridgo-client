import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Text, View } from "react-native";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorState } from "@/components/ErrorState";
import { FormScreen } from "@/components/FormScreen";
import { OrderDocumentState } from "@/components/OrderDocumentState";
import { PrintSticker } from "@/components/PrintSticker";
import { RefundBreakdownCard } from "@/components/refund/RefundBreakdownCard";
import { RefundImage } from "@/components/refund/RefundImage";
import { RefundStageRail } from "@/components/refund/RefundStageRail";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SkeletonLine, SkeletonList, SkeletonPill } from "@/components/Skeleton";
import { SpecRow } from "@/components/SpecRow";
import { StatusChip } from "@/components/StatusChip";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { shopFailureRefundView } from "@/lib/heldPayment";
import * as api from "@/lib/api";
import { formatPhp } from "@/lib/api";
import { refundErrorMessage } from "@/lib/copy";
import { formatDeadline } from "@/lib/deadline";
import {
  canReplaceDestination,
  canWithdrawRefund,
  currentRefund,
  creditCopy,
  handoverCompleted,
  isDeliveryCredit,
  isRefundActive,
  refundHeadline,
  refundHistoryRow,
  refundKindLabel,
  refundProviderLabel,
  refundMeta,
  refundRejectionReason,
} from "@/lib/refunds";
import { formatTimelineStamp } from "@/lib/relativeTime";
import {
  replacementRefundHistoryLabel,
  replacementRefundReason,
  voucherRemedyBreakdown,
  replacementRefundView,
} from "@/lib/expressReplacement";
import { useSession } from "@/store/session";
import { shopRecoveryWithdrawNote } from "@/lib/shopRecovery";

/**
 * One order's refund: where it stands, what comes back, where it goes, and
 * what has happened to it.
 *
 * The screen leads with the one question a client has — has my money moved?
 * — and keeps "approved" and "sent" visibly apart all the way down: the rail
 * has a Sent stop of its own, the chip on an approved refund carries a clock,
 * and the transfer section only exists once Operations has recorded one.
 */
export default function RefundScreen() {
  const { orderId, refundId } = useLocalSearchParams<{ orderId?: string; refundId?: string }>();
  const owner = useSession((state) => state.user?.id);
  if (typeof orderId !== "string" || !orderId.trim() ||
      (refundId != null && (typeof refundId !== "string" || !refundId.trim()))) {
    return <OrderDocumentState illustration="wallet" title="Incomplete refund link" body="Open the refund from your order." />;
  }
  return <RefundDetail key={JSON.stringify([owner, orderId, refundId])} orderId={orderId} refundId={refundId} />;
}

function RefundDetail({ orderId, refundId }: { orderId: string; refundId?: string }) {
  const router = useRouter();
  const scroll = useRef<{ scrollTo?: (opts: { y: number; animated?: boolean }) => void }>(null);
  const [order, setOrder] = useState<api.Order | null>(null);
  const [refund, setRefund] = useState<api.Refund | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const withdrawal = useRef<{ revision: string; key: string } | null>(null);
  const submitting = useRef(false);
  const focused = useRef(false);
  const sequence = useRef(0);

  const load = useCallback(async () => {
    const current = ++sequence.current;
    try {
      const [nextOrder, refunds] = await Promise.all([api.getOrder(orderId), api.listOrderRefunds(orderId)]);
      if (current !== sequence.current) return;
      // An explicit link never falls back to another request on the same order.
      const matches = nextOrder.id === orderId ? refunds.filter((row) => row.orderId === orderId) : [];
      const next = refundId ? matches.find((row) => row.id === refundId) ?? null : currentRefund(matches);
      setOrder(nextOrder.id === orderId ? nextOrder : null);
      setRefund((latest) => latest && next && latest.id === next.id && latest.version > next.version ? latest : next);
      if (!next || !canWithdrawRefund(next)) setActionError(null);
      setWithdrawing((shown) => next && shown === `${next.id}:${next.version}` ? shown : null);
      setError(null);
    } catch (caught) {
      if (current !== sequence.current) return;
      setWithdrawing(null);
      setError(refundErrorMessage(caught, "GRIDGO could not load this refund. Check your connection and try again."));
    } finally {
      if (current === sequence.current) setLoaded(true);
    }
  }, [orderId, refundId]);

  // Refund events invalidate orders, payouts and claims.
  useLiveRefresh(["orders", "payouts", "claims"], load, { refreshOnFocus: false });
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      void load();
      return () => {
        sequence.current++;
        focused.current = false;
        setWithdrawing(null);
      };
    }, [load]),
  );

  const replacement = refund ? replacementRefundView(order, refund) : null;
  const failure = refund ? shopFailureRefundView(order, refund) : null;
  const systemRaised = !!replacement || !!failure;
  const revision = refund ? `${refund.id}:${refund.version}` : null;
  const canWithdraw = !error && !!refund && canWithdrawRefund(refund) && !systemRaised;
  const noCash = (replacement ?? failure)?.noCash === true;
  const withdraw = async () => {
    if (!refund || !revision || withdrawing !== revision || !canWithdraw || !focused.current || submitting.current) return;
    submitting.current = true;
    if (withdrawal.current?.revision !== revision) {
      withdrawal.current = { revision, key: api.newIdempotencyKey() };
    }
    setBusy(true);
    setActionError(null);
    try {
      const updated = await api.withdrawRefund(
        refund.id,
        { expectedVersion: refund.version, reason: "The client withdrew the request in the app." },
        withdrawal.current.key,
      );
      withdrawal.current = null;
      if (!focused.current) return;
      // A background read started before withdrawal must not reopen the request.
      sequence.current++;
      if (updated.orderId === orderId && updated.id === refund.id) {
        setRefund((latest) => latest?.id === updated.id && latest.version <= updated.version ? updated : latest);
        scroll.current?.scrollTo?.({ y: 0, animated: false });
      }
      void load();
    } catch (caught) {
      if (!focused.current) return;
      setActionError(refundErrorMessage(caught, "Couldn’t confirm withdrawal. Check your connection and try again."));
      void load();
    } finally {
      submitting.current = false;
      setWithdrawing(null);
      setBusy(false);
    }
  };

  if (!loaded && !refund) {
    return (
      <FormScreen>
        <View className="gg-page gap-4 pt-4" accessibilityLabel="Loading your refund">
          <SkeletonPill width="w-40" />
          <SkeletonLine width="w-3/4" height="h-7" />
          <SkeletonLine width="w-1/2" height="h-5" />
          <View className="mt-4">
            <SkeletonList count={2} />
          </View>
        </View>
      </FormScreen>
    );
  }

  if (!refund || !order) {
    if (error) {
      return <OrderDocumentState orderId={orderId} title="Couldn’t open refund" body={error} onRetry={() => void load()} />;
    }
    return (
      <OrderDocumentState
        orderId={order ? orderId : undefined}
        illustration="wallet"
        title={refundId ? "Refund unavailable" : "No refund requested"}
        body={refundId ? "Open the order to check the latest request." : "Check your order for refund options."}
      />
    );
  }

  const meta = refundMeta(refund);
  const credit = isDeliveryCredit(refund);
  const { headline, detail } = replacement?.copy ?? failure?.copy ?? refundHeadline(refund, order);
  const rejection = refundRejectionReason(refund);
  const history = [...refund.history].reverse().map((entry) => {
    const row = refundHistoryRow(entry);
    const label = systemRaised ? replacementRefundHistoryLabel(entry.kind) : null;
    return label ? { ...row, label } : row;
  });

  return (
    <FormScreen scrollRef={scroll}>
      <View className="gg-page gap-5 pb-8 pt-2">
        <View className="gap-2">
          <View className="flex-row items-center gap-3">
            <PrintSticker name="wallet" size={42} />
            <View className="min-w-0 flex-1 items-start gap-1">
              <StatusChip tone={meta.tone} label={meta.label} icon={meta.icon} />
              <Text className="text-caption text-text-secondary">{order.title}</Text>
            </View>
          </View>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" className="text-h2 text-text-primary">{headline}</Text>
          <Text className="text-body text-text-secondary">{detail}</Text>
        </View>

        {(replacement ?? failure)?.showRail === false ? null : <RefundStageRail status={refund.status} />}

        {error ? <ErrorState label="Not up to date" body={error} onRetry={() => void load()} /> : null}
        {actionError ? <ErrorState label="Not done" body={actionError} /> : null}

        {rejection ? (
          <View className="gap-3">
            <Text accessibilityRole="header" className="text-overline text-text-secondary">WHY IT WAS NOT APPROVED</Text>
            <View className="gg-card gap-3">
              <Text className="text-body text-text-primary">{rejection}</Text>
            </View>
            <SecondaryButton label="Message GRIDGO support" onPress={() => router.push("/chat")} />
          </View>
        ) : null}

        {/* Once money has moved, the transfer is what the client came to see. */}
        {refund.payment ? (
          <View className="gap-3">
            <Text accessibilityRole="header" className="text-overline text-text-secondary">THE TRANSFER</Text>
            <View className="gg-card gap-3">
              <Text className="text-body-lg font-medium text-text-primary">
                {refund.payment.evidenceLabel || "Wallet transfer evidence"}
              </Text>
              <RefundImage fileId={refund.payment.receiptFileId} alt="Wallet transfer evidence" />
              <View>
                <SpecRow label="Amount sent" value={formatPhp(refund.payment.amountMinor)} whole />
                <SpecRow label="Sent" value={formatTimelineStamp(refund.payment.paidAt)} whole />
                <SpecRow label="Wallet reference" value={refund.payment.reference} whole />
              </View>
              <Text className="text-caption text-text-muted">
                This transfer record from GRIDGO is not an official receipt.
              </Text>
            </View>
          </View>
        ) : null}

        {/* A confirmed cancellation already has its exact amount; until
            Operations settles it, that is the figure the client agreed to. */}
        {!noCash && !refund.settlement && refund.cancellationQuote && isRefundActive(refund) ? (
          <View className="gap-3">
            <Text accessibilityRole="header" className="text-overline text-text-secondary">WHAT COMES BACK</Text>
            <RefundBreakdownCard settlement={refund.cancellationQuote.refund} order={order} />
            <Text className="text-caption text-text-muted">
              The amount you confirmed when you cancelled. Transfer is pending.
            </Text>
          </View>
        ) : null}

        {refund.settlement ? (
          <View className="gap-3">
            <Text accessibilityRole="header" className="text-overline text-text-secondary">
              {noCash ? "YOUR PAYMENT" : refund.status === "paid" ? "WHAT WAS REFUNDED" : "WHAT COMES BACK"}
            </Text>
            {noCash ? (
              /* A voucher remedy returns no cash: a ₱0.00 "partial refund" would read as money lost. */
              <View className="gg-card">
                <Text className="text-body text-text-primary">{voucherRemedyBreakdown}</Text>
              </View>
            ) : credit ? (
              /* A credit only: the rest of the order is untouched. */
              <View className="gg-card gap-2">
                <SpecRow label={creditCopy(refund).label} value={formatPhp(refund.settlement.totalMinor)} whole />
                <Text className="text-caption text-text-muted">{creditCopy(refund).explain}</Text>
              </View>
            ) : (
              <RefundBreakdownCard settlement={refund.settlement} order={order} />
            )}
            {refund.settlement.reason.trim() ? (
              <View className="gg-panel gap-1">
                <Text className="text-caption text-text-muted">
                  Operations&apos; note · approved {formatTimelineStamp(refund.settlement.approvedAt)}
                </Text>
                <Text className="text-body text-text-primary">{refund.settlement.reason}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* A voucher remedy moves no money, so there is no account to ask for (review). */}
        {noCash ? null : (
          <View className="gap-2">
            <Text accessibilityRole="header" className="text-overline text-text-secondary">YOUR RECEIVING ACCOUNT</Text>
            {refund.destination ? (
              <View className="gg-card flex-row flex-wrap items-center gap-3">
                <RefundImage key={refund.destination.qrFileId} fileId={refund.destination.qrFileId} alt="Your receiving QR" size="qr" />
                <View className="min-w-0 grow basis-40 gap-1">
                  <Text className="text-body font-medium text-text-primary">{refund.destination.accountName}</Text>
                  <Text className="text-body text-text-secondary">{refundProviderLabel(refund.destination.provider)}</Text>
                  <Text className="text-caption text-text-secondary">Only you and Operations can see this.</Text>
                </View>
              </View>
            ) : (
              <Text className="text-body text-text-secondary">
                {canReplaceDestination(refund) ? "Add a receiving QR for this refund." : "No receiving QR on file."}
              </Text>
            )}
            {canReplaceDestination(refund) ? (
              <SecondaryButton
                label={refund.destination ? "Change receiving QR" : "Add receiving QR"}
                disabled={busy || !!error}
                onPress={() => router.push({
                  pathname: "/order/refund-account",
                  params: { orderId: order.id, refundId: refund.id },
                })}
              />
            ) : null}
          </View>
        )}

        <View className="gap-3">
          <Text accessibilityRole="header" className="text-overline text-text-secondary">
            {credit ? "WHY THIS CREDIT" : systemRaised ? "WHY THIS REFUND" : "YOUR REQUEST"}
          </Text>
          <View className="gg-card gap-3">
            <View className="gap-1">
              <Text className="text-body-lg font-medium text-text-primary">
                {systemRaised ? "Order cancelled" : refundKindLabel(refund.kind)}
              </Text>
              <Text className="text-caption text-text-muted">
                {credit ? creditCopy(refund).when : systemRaised ? "Started" : "Sent"} {formatTimelineStamp(refund.createdAt)}
                {refund.filingDeadlineAt ? ` · Filing deadline ${formatDeadline(refund.filingDeadlineAt)}` : ""}
              </Text>
            </View>
            <Text className="text-body text-text-primary">{failure ? "The shop could not complete this order." : replacement
              ? replacementRefundReason(order?.expressOrder?.fileReplacement?.latest?.shopAnswer, noCash)
              : refund.reason}</Text>
            {refund.evidenceFileIds.length ? (
              <View className="flex-row flex-wrap gap-2">
                {refund.evidenceFileIds.map((fileId, index) => (
                  <RefundImage key={fileId} fileId={fileId} alt={`Photo ${index + 1} you sent`} size="thumb" />
                ))}
              </View>
            ) : null}
          </View>
          {canWithdraw ? (
            <SecondaryButton label="Withdraw request" disabled={busy} onPress={() => setWithdrawing(revision)} />
          ) : null}
        </View>

        {history.length ? (
          <View className="gap-3">
            <Text accessibilityRole="header" className="text-overline text-text-secondary">HISTORY</Text>
            <View className="gg-card">
              {history.map((row, index) => (
                <View
                  key={`${row.at}-${index}`}
                  className={
                    index === history.length - 1
                      ? "flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2"
                      : "flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-outline-subtle py-2"
                  }
                >
                  <Text className="max-w-full text-body text-text-primary">{row.label}</Text>
                  <Text className="max-w-full text-caption text-text-secondary">{formatTimelineStamp(row.at)}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </View>

      <ConfirmDialog
        visible={withdrawing === revision && canWithdraw}
        question="Withdraw this refund request?"
        body={
          shopRecoveryWithdrawNote(order, refund.id) ??
          (handoverCompleted(order) || order.state === "cancelled"
            ? "No money will be refunded. You can only ask again while the filing window is open."
            : "The order resumes and nothing is refunded. You can ask again while the filing window is open.")
        }
        confirmLabel="Withdraw request"
        cancelLabel="Keep it"
        tone="destructive"
        busy={busy}
        onConfirm={() => void withdraw()}
        onCancel={() => setWithdrawing(null)}
      />
    </FormScreen>
  );
}
