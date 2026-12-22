import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorState } from "@/components/ErrorState";
import { EvidencePhotoList } from "@/components/EvidencePhotoList";
import { FormField } from "@/components/form/FormField";
import { PrintSticker } from "@/components/PrintSticker";
import { QuickActionIcon } from "@/components/QuickActionIcon";
import { TextField } from "@/components/form/TextField";
import { FormScreen } from "@/components/FormScreen";
import { WhyWeAsk } from "@/components/legal/WhyWeAsk";
import { PrimaryButton } from "@/components/PrimaryButton";
import { RefundAccountFields } from "@/components/refund/RefundAccountFields";
import { RefundBreakdownCard } from "@/components/refund/RefundBreakdownCard";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SkeletonLine, SkeletonList } from "@/components/Skeleton";
import { StatusChip } from "@/components/StatusChip";
import * as api from "@/lib/api";
import type { RefundKind } from "@/lib/api";
import { formatDeadline } from "@/lib/deadline";
import { refundErrorMessage } from "@/lib/copy";
import { storedFileIds } from "@/lib/imageUpload";
import {
  MAX_REFUND_EVIDENCE,
  MAX_REFUND_REASON,
  REFUND_CLOSED_COPY,
  REFUND_EVIDENCE_MAX_MIB,
  MIN_REFUND_REASON,
  cancellationQuoteCopy,
  cancellationQuoteRefusal,
  cancelledAwaitingRefund,
  accountNameProblem,
  checkRefundReason,
  destinationInput,
  handoverCompleted,
  missingDestination,
  refundEntry,
  refundPolicyCopy,
  refundReasonPlaceholder,
  type RefundEntry,
} from "@/lib/refunds";
import { useRefundDraft } from "@/store/refundDraft";

/** Read eligibility before taking files. Only the confirmed quote may be sent. */
export default function RefundRequestScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  return <RefundRequest key={orderId} orderId={orderId} />;
}

function RefundRequest({ orderId }: { orderId: string }) {
  const router = useRouter();

  const [order, setOrder] = useState<api.Order | null>(null);
  const [entry, setEntry] = useState<RefundEntry | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const [accountStep, setAccountStep] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const scope = `request:${orderId}`;
  const bind = useRefundDraft((state) => state.bind);
  const kind = useRefundDraft((state) => state.kind);
  // Verdicts, never the typed text: a letter redraws only its own field (C8).
  const reasonProblem = useRefundDraft((state) => checkRefundReason(state.reason));
  const reasonTyped = useRefundDraft((state) => state.reason.length > 0);
  const evidence = useRefundDraft((state) => state.evidence);
  const qr = useRefundDraft((state) => state.qr);
  const provider = useRefundDraft((state) => state.provider);
  const nameProblem = useRefundDraft((state) => accountNameProblem(state.accountName));
  const owned = useRefundDraft((state) => state.ownershipConfirmed);
  const busy = useRefundDraft((state) => state.busy);
  const error = useRefundDraft((state) => state.error);
  const quoteRead = useRefundDraft((state) => state.quote);
  const quoteNotice = useRefundDraft((state) => state.quoteNotice);
  const setKind = useRefundDraft((state) => state.setKind);
  const addEvidence = useRefundDraft((state) => state.addEvidence);
  const removeEvidence = useRefundDraft((state) => state.removeEvidence);
  const retryEvidence = useRefundDraft((state) => state.retryEvidence);

  useEffect(() => {
    if (orderId) bind(scope);
  }, [bind, orderId, scope]);

  const load = useCallback(async () => {
    if (!orderId) return;
    setLoadError(null);
    setEntry(null);
    try {
      const [nextOrder, refunds] = await Promise.all([api.getOrder(orderId), api.listOrderRefunds(orderId)]);
      if (useRefundDraft.getState().scope !== scope) return;
      const nextEntry = refundEntry(nextOrder, refunds);
      setOrder(nextOrder);
      setEntry(nextEntry);
      if (nextEntry.kind !== "eligible") return;
      // The likelier of the two, chosen for them: after handover it is about
      // the goods, before it the client is calling the job off.
      const draft = useRefundDraft.getState();
      if (cancelledAwaitingRefund(nextOrder) && draft.kind !== "cancellation") draft.setKind("cancellation");
      else if (!draft.kind) draft.setKind(handoverCompleted(nextOrder) ? "complaint" : "cancellation");
      if (useRefundDraft.getState().kind === "cancellation" && !cancelledAwaitingRefund(nextOrder)) await draft.loadQuote(orderId);
    } catch (caught) {
      setLoadError(refundErrorMessage(caught, "GRIDGO could not open this order. Check your connection and try again."));
    }
  }, [orderId, scope]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  const chooseKind = (value: RefundKind) => {
    if (busy || kind === value) return;
    setShowBreakdown(false);
    setKind(value);
    const { quote } = useRefundDraft.getState();
    if (value === "cancellation" && orderId && !cancelledAwaitingRefund(order) && (quote.phase === "idle" || quote.phase === "failed")) {
      void useRefundDraft.getState().loadQuote(orderId);
    }
  };

  // Already cancelled by GRIDGO: no quote to read, the request asks for it all back.
  const cancelling = kind === "cancellation" && !cancelledAwaitingRefund(order);
  const quote = cancelling && quoteRead.phase === "ready" ? quoteRead.quote : null;
  const refusal = cancelling && quoteRead.phase === "refused" ? quoteRead.refusal : null;
  const blocked = refusal?.kind === "blocked";
  const paymentCheck = refusal?.code === "refund_collection_reconciliation_required";
  const quoteFailure = cancelling && quoteRead.phase === "failed" ? quoteRead.message : null;
  const quoteLoading = cancelling && (quoteRead.phase === "idle" || quoteRead.phase === "loading");
  const canRequest = !!kind && (!cancelling || !!quote || refusal?.kind === "review");
  const qrFileId = qr?.phase === "stored" ? qr.fileId : null;
  const photoProblem = evidence.some((slot) => slot.phase === "failed")
    ? "Retry or remove the failed photo."
    : evidence.some((slot) => slot.phase === "sending") ? "Uploading photos…" : null;
  const missing = qr?.phase === "sending"
    ? "Uploading QR…"
    : missingDestination({ qrFileId, provider, accountNameProblem: nameProblem, ownershipConfirmed: owned });

  const send = async () => {
    const draft = useRefundDraft.getState();
    const input = destinationInput({ qrFileId, provider, accountName: draft.accountName, ownershipConfirmed: owned });
    if (!orderId || !kind || !input || draft.busy || draft.scope !== scope || draft.kind !== kind) return;
    if (!accountStep || !canRequest || reasonProblem || photoProblem || missing || (cancelling && draft.quote !== quoteRead)) return;
    draft.setBusy(true);
    draft.setError(null);
    try {
      const refund = await api.requestRefund(
        orderId,
        {
          kind,
          reason: draft.reason.trim(),
          evidenceFileIds: storedFileIds(evidence),
          destination: input,
          ...(quote ? { cancellationQuoteToken: quote.quoteToken } : {}),
        },
        draft.keyForSend(),
      );
      if (useRefundDraft.getState().scope !== scope) return;
      setConfirming(false);
      useRefundDraft.getState().reset();
      router.replace({ pathname: "/order/refund", params: { orderId, refundId: refund.id } });
    } catch (caught) {
      if (useRefundDraft.getState().scope !== scope) return;
      setConfirming(false);
      // The facts moved between the amount shown and the tap: show the new
      // amount and ask again. Never send it for them.
      if (caught instanceof api.ApiError && caught.message === "cancellation_quote_stale") {
        setAccountStep(false);
        setShowBreakdown(false);
        await draft.requote(orderId, quote);
        return;
      }
      if (caught instanceof api.ApiError && ["refund_window_closed", "refund_already_open", "refund_payment_not_verified"].includes(caught.message)) {
        setAccountStep(false);
        await load();
        if (useRefundDraft.getState().scope !== scope) return;
      } else if (cancelling) {
        const refusal = cancellationQuoteRefusal(caught);
        if (refusal) {
          setAccountStep(false);
          draft.setQuoteRefusal(refusal);
          return;
        }
      }
      useRefundDraft
        .getState()
        .setError(refundErrorMessage(caught, "Couldn’t confirm your request. Check your connection and try again."));
    } finally {
      if (useRefundDraft.getState().scope === scope) draft.setBusy(false);
    }
  };

  if (loadError) {
    return (
      <FormScreen>
        <View className="gg-page gap-3 pt-4">
          <ErrorState label="Could not open" body={loadError} onRetry={() => void load()} />
        </View>
      </FormScreen>
    );
  }

  if (!order || order.id !== orderId || !entry) {
    return (
      <FormScreen>
        <View className="gg-page gap-4 pt-4" accessibilityLabel="Loading">
          <SkeletonLine width="w-3/4" height="h-7" />
          <SkeletonList count={2} />
        </View>
      </FormScreen>
    );
  }

  if (entry.kind === "paid") {
    return <Redirect href={{ pathname: "/order/refund", params: { orderId: order.id, refundId: entry.refundId } }} />;
  }
  if (entry.kind !== "eligible") {
    return (
      <FormScreen>
        <View className="gg-page gap-4 pt-4">
          <Text className="text-h2 text-text-primary">
            {entry.kind === "open" ? "A refund request is already open" : "A refund cannot be requested here"}
          </Text>
          <Text className="text-body-lg text-text-secondary">
            {entry.kind === "open"
              ? "Only one request can be open on an order. Open it to see where it stands."
              : entry.kind === "closed"
                ? REFUND_CLOSED_COPY
                : "There is no confirmed payment on this order to refund."}
          </Text>
          {entry.kind === "open" ? (
            <SecondaryButton
              label="View refund"
              onPress={() => router.replace({ pathname: "/order/refund", params: { orderId: order.id } })}
            />
          ) : (
            <SecondaryButton label="Back to the order" onPress={() => router.back()} />
          )}
        </View>
      </FormScreen>
    );
  }

  const policy = quote ? cancellationQuoteCopy(quote, order.fulfillmentMode)
    : refusal ? { headline: "Refund review", detail: refusal.message }
    : cancelledAwaitingRefund(order)
      ? { headline: `Full refund · ${api.formatPhp(entry.paidMinor)}`, detail: "No shop could take this order. GRIDGO cancelled it for you." }
      : refundPolicyCopy(entry);
  const account = accountStep && canRequest;
  const canChooseKind = !cancelledAwaitingRefund(order) && (!handoverCompleted(order) || cancelling);

  return (
    <FormScreen
      key={account ? "account" : "request"}
      overlay={
        <ConfirmDialog
          visible={confirming && account}
          question={quote
            ? `Cancel ${order.title} and get back ${api.formatPhp(quote.refund.totalMinor)}?`
            : `Send a refund request for ${order.title}?`}
          body={cancelledAwaitingRefund(order)
            ? "GRIDGO will check your account and send the refund to your QR."
            : "Sending pauses the job. You can withdraw until approval. GRIDGO sends approved refunds to your QR."}
          confirmLabel={quote ? "Cancel and send" : "Send request"}
          cancelLabel="Not yet"
          busy={busy}
          onConfirm={() => void send()}
          onCancel={() => setConfirming(false)}
        />
      }
      footer={canRequest ? (
        <View className="gap-2 bg-surface px-4 pb-2 pt-3">
          {error ? <Text accessibilityRole="alert" className="text-body text-error">{error}</Text> : null}
          {account ? (
            <>
              {missing && !busy && qr?.phase === "stored" ? (
                <Text className="text-caption text-text-secondary" accessibilityLiveRegion="polite">{missing}</Text>
              ) : null}
              <PrimaryButton
                label={busy ? "Sending…" : "Send refund request"}
                busy={busy}
                disabled={Boolean(missing || reasonProblem || photoProblem) || busy}
                onPress={() => setConfirming(true)}
              />
            </>
          ) : (
            <>
              {photoProblem ? <Text className="text-caption text-text-secondary" accessibilityLiveRegion="polite">{photoProblem}</Text> : null}
              <PrimaryButton
                label="Continue"
                accessibilityHint="Next, choose where to receive your refund."
                disabled={Boolean(reasonProblem || photoProblem) || busy}
                onPress={() => setAccountStep(true)}
              />
            </>
          )}
        </View>
      ) : null}
    >
      <View className="gg-page gap-4 pb-6 pt-2">
        <RequestHeader title={order.title} account={account} canRequest={canRequest} busy={busy} onEdit={() => setAccountStep(false)} />
        {account ? (
          <RefundAccountFields disabled={busy} />
        ) : (
          <>
            {canChooseKind ? (
              <RequestType kind={kind} busy={busy} onChange={chooseKind} />
            ) : null}
            {quoteLoading ? (
              <View className="gap-3" accessibilityLabel="Working out your refund">
                <SkeletonLine width="w-3/4" height="h-7" />
                <SkeletonList count={1} />
              </View>
            ) : quoteFailure ? (
              <ErrorState label="Couldn’t check refund" body={quoteFailure} onRetry={() => void load()} />
            ) : blocked ? (
              <View className="gap-3">
                <View className="gg-card items-center gap-3 py-6" accessibilityLiveRegion="polite">
                  <PrintSticker name={paymentCheck ? "clock" : "receipt"} size={64} />
                  <Text className="text-center text-h2 text-text-primary">
                    {paymentCheck ? "Checking payment" : "Cancellation unavailable"}
                  </Text>
                  <Text className="text-center text-body text-text-secondary">{refusal.message}</Text>
                </View>
                {paymentCheck ? <PrimaryButton label="Check again" onPress={() => void load()} /> : null}
                <SecondaryButton label="Message GRIDGO" icon={<QuickActionIcon name="chat" size={25} disabled={false} />} onPress={() => router.push("/chat")} />
                <Pressable accessibilityRole="button" onPress={() => router.back()} className="gg-touch items-center justify-center active:opacity-60">
                  <Text className="text-body font-medium text-text-secondary">Back to the order</Text>
                </Pressable>
              </View>
            ) : (
              <>
                {quote && quoteNotice ? (
                  <View className="items-start gap-2" accessibilityLiveRegion="polite">
                    <StatusChip tone="warning" label="Check the amount again" icon="triangle-alert" />
                    <Text className="text-body text-text-secondary">{quoteNotice}</Text>
                  </View>
                ) : null}
                <View className="gg-card gap-2">
                  <View className="flex-row items-center gap-3">
                    <PrintSticker name="wallet" size={40} />
                    <View className="min-w-0 flex-1 gap-1">
                      <Text className="text-body-lg font-bold text-text-primary">{policy.headline}</Text>
                      <Text className="text-body text-text-secondary">{policy.detail}</Text>
                      {entry.deadlineAt ? <Text className="text-caption font-medium text-text-primary">Request by {formatDeadline(entry.deadlineAt)}</Text> : null}
                    </View>
                  </View>
                  {quote ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Refund breakdown"
                      accessibilityState={{ expanded: showBreakdown }}
                      onPress={() => setShowBreakdown(!showBreakdown)}
                      className="gg-touch flex-row items-center justify-between gap-2 active:opacity-60"
                    >
                      <Text className="flex-1 text-body font-medium text-text-primary">Refund breakdown</Text>
                      <Text aria-hidden className="text-h2 text-text-secondary">{showBreakdown ? "−" : "+"}</Text>
                    </Pressable>
                  ) : null}
                </View>
                {quote && showBreakdown ? <RefundBreakdownCard settlement={quote.refund} order={order} /> : null}
                <FormField
                  label={kind === "complaint" ? "What happened?" : "Reason for refund"}
                  helper={reasonProblem ? `At least ${MIN_REFUND_REASON} characters` : null}
                  error={reasonTyped ? reasonProblem : null}
                >
                  <RefundReasonField placeholder={refundReasonPlaceholder(kind)} disabled={busy} />
                </FormField>
                <FormField label="Photos" optional>
                  <EvidencePhotoList
                    photos={evidence}
                    max={MAX_REFUND_EVIDENCE}
                    disabled={busy}
                    onAdd={() => void addEvidence()}
                    onRemove={removeEvidence}
                    onRetry={retryEvidence}
                  />
                  <WhyWeAsk>{`Only you and GRIDGO Operations see photos for this review. Up to ${MAX_REFUND_EVIDENCE} photos · ${REFUND_EVIDENCE_MAX_MIB} MB each.`}</WhyWeAsk>
                </FormField>
              </>
            )}
          </>
        )}
      </View>
    </FormScreen>
  );
}

function RequestHeader({ title, account, canRequest, busy, onEdit }: {
  title: string;
  account: boolean;
  canRequest: boolean;
  busy: boolean;
  onEdit: () => void;
}) {
  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between gap-3">
        <Text className="min-w-0 flex-1 text-caption text-text-secondary">{title}</Text>
        {canRequest ? <Text className="text-caption text-text-secondary">{account ? "Step 2 of 2" : "Step 1 of 2"}</Text> : null}
      </View>
      <View className="min-h-11 flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1">
          <Text accessibilityRole="header" className="text-h2 text-text-primary">
            {account ? "Receiving account" : "Your request"}
          </Text>
        </View>
        {account ? (
          <Pressable
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Edit request"
            onPress={onEdit}
            className="gg-touch justify-center pl-1 active:opacity-60"
          >
            <Text className="text-caption font-bold text-text-primary">Edit request</Text>
          </Pressable>
        ) : null}
      </View>
      {canRequest ? (
        <View className="flex-row gap-1">
          <View className="h-1 flex-1 rounded-full bg-action-yellow" />
          <View className={account ? "h-1 flex-1 rounded-full bg-action-yellow" : "h-1 flex-1 rounded-full bg-outline"} />
        </View>
      ) : null}
    </View>
  );
}

function RequestType({ kind, busy, onChange }: {
  kind: RefundKind | null;
  busy: boolean;
  onChange: (kind: RefundKind) => void;
}) {
  return (
    <View className="flex-row gap-1 rounded-field bg-surface-variant p-1" accessibilityRole="radiogroup" accessibilityLabel="Request type">
      {(["cancellation", "complaint"] as const).map((value) => (
        <Pressable
          key={value}
          accessibilityRole="radio"
          accessibilityState={{ checked: kind === value, disabled: busy }}
          disabled={busy}
          className={kind === value
            ? "gg-touch flex-1 items-center justify-center rounded-field bg-accent px-2 py-2"
            : "gg-touch flex-1 items-center justify-center rounded-field px-2 py-2 active:opacity-60"}
          onPress={() => onChange(value)}
        >
          <Text className={kind === value
            ? "text-center text-body font-medium text-accent-on"
            : "text-center text-body font-medium text-text-secondary"}>
            {value === "cancellation" ? "Cancel order" : "Order issue"}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The one part of the form a letter of the reason redraws (finding C8). */
function RefundReasonField({ placeholder, disabled }: { placeholder: string; disabled: boolean }) {
  const reason = useRefundDraft((state) => state.reason);
  const setReason = useRefundDraft((state) => state.setReason);
  return (
    <TextField
      value={reason}
      onChangeText={setReason}
      placeholder={placeholder}
      accessibilityLabel="Tell Operations what happened"
      multiline
      maxLength={MAX_REFUND_REASON}
      editable={!disabled}
    />
  );
}
