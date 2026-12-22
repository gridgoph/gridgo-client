import { usePreventRemove } from "expo-router/react-navigation";
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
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
import { OrderDocumentState } from "@/components/OrderDocumentState";
import { PrimaryButton } from "@/components/PrimaryButton";
import { RefundAccountFields } from "@/components/refund/RefundAccountFields";
import { RefundBreakdownCard } from "@/components/refund/RefundBreakdownCard";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SkeletonLine, SkeletonList } from "@/components/Skeleton";
import { StatusChip } from "@/components/StatusChip";
import { useServerDeadlineNow } from "@/hooks/useServerDeadlineNow";
import * as api from "@/lib/api";
import type { RefundKind } from "@/lib/api";
import { formatDeadline } from "@/lib/deadline";
import { refundErrorMessage } from "@/lib/copy";
import { storedFileIds } from "@/lib/imageUpload";
import {
  MAX_REFUND_EVIDENCE,
  MAX_REFUND_REASON,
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
  refundDestinationLabel,
  refundEntry,
  refundPolicyCopy,
  refundReasonPlaceholder,
  type RefundEntry,
} from "@/lib/refunds";
import { serverNow } from "@/lib/serverClock";
import { useRefundDraft } from "@/store/refundDraft";
import { useSession } from "@/store/session";

/** Read eligibility before taking files. Only the confirmed quote may be sent. */
export default function RefundRequestScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const owner = useSession((state) => state.user?.id);
  if (typeof orderId !== "string" || !orderId.trim()) {
    return <OrderDocumentState illustration="wallet" title="Choose an order" body="Open an order to check its refund options." />;
  }
  return <RefundRequest key={JSON.stringify([owner, orderId])} orderId={orderId} />;
}

function RefundRequest({ orderId }: { orderId: string }) {
  const router = useRouter();

  const [order, setOrder] = useState<api.Order | null>(null);
  const [eligibility, setEntry] = useState<RefundEntry | null>(null);
  const deadline = eligibility?.kind === "eligible" ? eligibility.deadlineAt : null;
  const now = useServerDeadlineNow(deadline);
  const entry: RefundEntry | null = deadline && now >= Date.parse(deadline) ? { kind: "closed" } : eligibility;
  const sequence = useRef(0);
  const focused = useRef(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const [accountStep, setAccountStep] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const scope = `request:${orderId}`;
  const bound = useRefundDraft((state) => state.scope === scope);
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

  const load = useCallback(async () => {
    const read = ++sequence.current;
    const { generation, scope: activeScope } = useRefundDraft.getState();
    if (activeScope !== scope) return;
    const active = () => read === sequence.current && generation === useRefundDraft.getState().generation;
    setLoadError(null);
    setEntry(null);
    setConfirming(false);
    setAccountStep(false);
    try {
      const [nextOrder, refunds] = await Promise.all([api.getOrder(orderId), api.listOrderRefunds(orderId)]);
      if (!active()) return;
      if (nextOrder.id !== orderId) {
        setLoadError("Open your order again to check its refund options.");
        return;
      }
      const nextEntry = refundEntry(nextOrder, refunds.filter((row) => row.orderId === orderId), serverNow());
      setOrder(nextOrder);
      setEntry(nextEntry);
      if (nextEntry.kind !== "eligible") return;
      const draft = useRefundDraft.getState();
      // An earlier cancellation draft can outlive delivery of the print.
      const cancelled = cancelledAwaitingRefund(nextOrder);
      const nextKind = cancelled ? "cancellation" : handoverCompleted(nextOrder) ? "complaint" : draft.kind ?? "cancellation";
      if (draft.kind !== nextKind) draft.setKind(nextKind);
      if (nextKind === "cancellation" && !cancelled) await draft.loadQuote(orderId);
    } catch (caught) {
      if (!active()) return;
      setLoadError(refundErrorMessage(caught, "Check your connection and try again."));
    }
  }, [orderId, scope]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    bind(scope);
    void load();
    return () => {
      sequence.current++;
      focused.current = false;
      setConfirming(false);
    };
  }, [bind, load, scope]));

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
  const canRequest = bound && entry?.kind === "eligible" && !!kind && (!cancelling || !!quote || refusal?.kind === "review");
  const qrFileId = qr?.phase === "stored" ? qr.fileId : null;
  const photoProblem = evidence.some((slot) => slot.phase === "failed")
    ? "Retry or remove the failed photo."
    : evidence.some((slot) => slot.phase === "sending") ? "Uploading photos…" : null;
  const missing = qr?.phase === "sending"
    ? "Uploading QR…"
    : missingDestination({ qrFileId, provider, accountNameProblem: nameProblem, ownershipConfirmed: owned });

  // The swipe/back button is the same one-step edit as the visible link.
  usePreventRemove(accountStep && canRequest && !busy, () => {
    setConfirming(false);
    setAccountStep(false);
  });

  const send = async () => {
    const draft = useRefundDraft.getState();
    const input = destinationInput({ qrFileId, provider, accountName: draft.accountName, ownershipConfirmed: owned });
    if (!focused.current || !confirming || !kind || !input || draft.busy || draft.scope !== scope || draft.kind !== kind) return;
    if (draft.qr !== qr || draft.provider !== provider || !draft.ownershipConfirmed || draft.evidence !== evidence) return;
    if (deadline && serverNow().getTime() >= Date.parse(deadline)) {
      setEntry({ kind: "closed" });
      setConfirming(false);
      return;
    }
    const current = () => useRefundDraft.getState().generation === draft.generation;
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
      if (!current()) return;
      setConfirming(false);
      draft.reset();
      if (focused.current) router.replace({ pathname: "/order/refund", params: { orderId, refundId: refund.id } });
    } catch (caught) {
      if (!current()) return;
      setConfirming(false);
      // The facts moved between the amount shown and the tap: show the new
      // amount and ask again. Never send it for them.
      if (caught instanceof api.ApiError && caught.message === "cancellation_quote_stale") {
        setAccountStep(false);
        setShowBreakdown(false);
        await draft.requote(orderId, quote);
        return;
      }
      if (caught instanceof api.ApiError && caught.message === "refund_window_closed") {
        setEntry({ kind: "closed" });
        return;
      }
      if (caught instanceof api.ApiError && ["refund_already_open", "refund_payment_not_verified"].includes(caught.message)) {
        setAccountStep(false);
        await load();
        if (!current()) return;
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
      if (current()) draft.setBusy(false);
    }
  };

  if (loadError) {
    return <OrderDocumentState orderId={orderId} title="Couldn’t open order" body={loadError} onRetry={() => void load()} />;
  }

  if (!bound || !order || order.id !== orderId || !entry) {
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
  if (entry.kind === "open") {
    return (
      <FormScreen>
        <View className="gg-page items-center gap-4 py-8">
          <PrintSticker name="wallet" size={68} />
          <Text accessibilityRole="header" className="text-center text-h2 text-text-primary">Refund already requested</Text>
          <Text className="text-center text-body text-text-secondary">{order.title}</Text>
          <View className="w-full">
            <PrimaryButton
              label="View refund"
              onPress={() => router.replace({ pathname: "/order/refund", params: { orderId, refundId: entry.refund.id } })}
            />
          </View>
        </View>
      </FormScreen>
    );
  }
  if (entry.kind === "closed") {
    return (
      <FormScreen>
        <View className="gg-page gap-4 py-8">
          <View className="items-center gap-3">
            <PrintSticker name="clock" size={68} />
            <Text accessibilityRole="header" className="text-center text-h2 text-text-primary">Refund window closed</Text>
            <Text className="text-center text-body text-text-secondary">{order.title}</Text>
          </View>
          <PrimaryButton label="Message GRIDGO" onPress={() => router.push("/chat")} />
          <SecondaryButton label="View this order" onPress={() => router.dismissTo({ pathname: "/order/[id]", params: { id: orderId } })} />
        </View>
      </FormScreen>
    );
  }
  if (entry.kind === "none") {
    const pending = Object.values(order.payments ?? {}).some((payment) => payment?.status === "pending_confirmation");
    return (
      <OrderDocumentState
        orderId={orderId}
        illustration="wallet"
        waiting={pending}
        title={pending ? "Checking payment" : "Refund unavailable"}
        body={pending ? "Check your order for confirmation before requesting a refund." : "Open this order for its payment status and help options."}
      />
    );
  }

  const policy = quote ? cancellationQuoteCopy(quote, order.fulfillmentMode)
    : refusal ? { headline: "Refund review", detail: refusal.message }
    : cancelledAwaitingRefund(order)
      ? { headline: `Full refund · ${api.formatPhp(entry.paidMinor)}`, detail: "No shop could take this order. GRIDGO cancelled it for you." }
      : refundPolicyCopy(entry);
  const account = accountStep && canRequest;
  const canChooseKind = !cancelledAwaitingRefund(order) && !handoverCompleted(order);
  const review = cancelledAwaitingRefund(order)
    ? "GRIDGO checks this account before sending the refund."
    : `${handoverCompleted(order) ? "Operations reviews your request." : "Sending pauses the job."} You can withdraw until approval. Approved refunds go to this QR.`;

  return (
    <FormScreen
      key={account ? "account" : "request"}
      overlay={
        <ConfirmDialog
          visible={confirming && account && !missing && !photoProblem && !reasonProblem}
          question={quote
            ? `Cancel ${order.title} and get back ${api.formatPhp(quote.refund.totalMinor)}?`
            : `Send a refund request for ${order.title}?`}
          body={confirming ? `${refundDestinationLabel(provider, useRefundDraft.getState().accountName)}\n\n${review}` : ""}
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
                <Pressable accessibilityRole="button" onPress={() => router.dismissTo({ pathname: "/order/[id]", params: { id: orderId } })} className="gg-touch items-center justify-center active:opacity-60">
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
