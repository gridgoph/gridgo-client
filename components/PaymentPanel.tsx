import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useFocusEffect } from "expo-router";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorState } from "@/components/ErrorState";
import { FormField } from "@/components/form/FormField";
import { TextField } from "@/components/form/TextField";
import { PaymentProofRow } from "@/components/PaymentProofRow";
import { PrintSticker } from "@/components/PrintSticker";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ReceiptProofViewer } from "@/components/ReceiptProofViewer";
import { SecondaryButton } from "@/components/SecondaryButton";
import { QrPaySheet, paymentQrFromSettings } from "@/components/QrPaySheet";
import { SpecRow } from "@/components/SpecRow";
import { usePaymentProof } from "@/hooks/usePaymentProof";
import * as api from "@/lib/api";
import { formatPhp, type Basket, type InstallmentCode, type Order } from "@/lib/api";
import { allGroupsPhrase } from "@/lib/basketGroups";
import { userFacingError } from "@/lib/copy";
import { afterPayCopy, checkPaymentReference, downpaymentPercentOf, MANUAL_CONFIRMATION_NOTICE, paymentInstallment, paysInFull, payInstruction, submittedAmountLabel } from "@/lib/payment";
import { liveGeneration } from "@/lib/live";
import { OCR_READING, OCR_UNREADABLE } from "@/lib/receiptOcr";
import { useOrderPayment } from "@/store/checkoutPayment";

type Props = {
  order: Order;
  installment: InstallmentCode;
  /**
   * The multi-shop basket this order is a group of. Its one payment covers
   * every group and is sent to the basket, never to one group's order.
   */
  basket?: Basket | null;
  onSubmitted: (order: Order) => void;
  /** An Express order: its step is written down before the picker opens (gridgo-client#548). */
  expressResume?: boolean;
};

/** A new order/installment gets fresh local confirmation state. */
export function PaymentPanel(props: Props) {
  return <PaymentForm key={`${props.order.id}:${props.installment}`} {...props} />;
}

function PaymentForm({ order, installment, basket, onSubmitted, expressResume = false }: Props) {
  const owner = `order:${order.id}:${installment}`;
  const proof = usePaymentProof(
    owner,
    useOrderPayment,
    "payment_proof",
    expressResume ? order.id : null,
    expressResume ? (order.expressOrder?.payBy ?? null) : null,
  );
  // A stacked order screen can regain focus after another order owned the draft.
  useFocusEffect(useCallback(() => { useOrderPayment.getState().bind(owner); }, [owner]));
  const reference = useOrderPayment((state) => state.cartId === owner ? state.reference : "");
  const setReference = useOrderPayment((state) => state.setReference);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [viewingProof, setViewingProof] = useState(false);
  const [settings, setSettings] = useState<api.PlatformSettings | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const loadSettings = useCallback(() => api.getSettings().then(
    (current) => { setSettings(current); setSettingsError(null); },
    () => { setSettingsError("The payment QR could not load. Try again before making a transfer."); },
  ), []);
  useEffect(() => { void loadSettings(); }, [loadSettings]);

  const record = paymentInstallment(order, installment);
  // One transfer for the whole multi-shop basket: its total, not this group's.
  const basketId = order.basketId ?? null;
  const rawDueMinor = basketId ? (basket?.totalMinor ?? null) : (record?.amountMinor ?? null);
  // Zero is not an amount to pay: no ₱0.00 and no QR for it (9BA29059).
  const dueMinor = rawDueMinor != null && rawDueMinor > 0 ? rawDueMinor : null;
  const inFull = paysInFull(order);
  const check = checkPaymentReference(reference);
  const ocrReading = proof.ocr.status === "reading";
  const ready = proof.state.phase === "stored" && Boolean(proof.state.fileId) && check.ok && !ocrReading && dueMinor !== null;
  const frozen = busy || confirming;
  // Never highlight a second transfer when correcting a receipt or resuming proof.
  const correcting = record?.status === "rejected" || Boolean(record?.rejectionReason);
  const startWithQr = !correcting && proof.state.phase === "empty" && !reference.trim() && dueMinor !== null;
  const QrButton = startWithQr ? PrimaryButton : SecondaryButton;
  const ReviewButton = startWithQr ? SecondaryButton : PrimaryButton;

  async function submit() {
    if (sending.current || !ready || !proof.state.fileId) return;
    const sessionGeneration = liveGeneration();
    const receiptGeneration = useOrderPayment.getState().generation;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const updated = basketId
        ? await api
            .submitBasketPayment(basketId, reference.trim(), proof.state.fileId)
            .then(() => api.getOrder(order.id))
        : await api.submitPayment(order.id, installment, reference.trim(), proof.state.fileId);
      const current = useOrderPayment.getState();
      if (liveGeneration() !== sessionGeneration || current.cartId !== owner || current.generation !== receiptGeneration) return;
      current.reset();
      void api.recordFunnel({ kind: "paid", orderId: order.id });
      onSubmitted(updated);
    } catch (e) {
      setError(userFacingError(e, "Your receipt did not reach Operations. Your screenshot and reference are kept here. Try sending them again; do not pay twice."));
    } finally {
      sending.current = false;
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <View className="gg-card gap-4">
      <View className="gap-2">
        <View className="flex-row items-center gap-3">
          <PrintSticker name="wallet" size={42} />
          <View className="min-w-0 flex-1">
            <Text accessibilityRole="header" className="text-body font-medium text-text-secondary">
              {installment === "balance" ? "Final payment due" : inFull ? "Pay in full" : "Initial payment due"}
            </Text>
            <Text selectable className="text-h1 text-text-primary">
              {dueMinor !== null ? formatPhp(dueMinor) : "Amount unavailable"}
            </Text>
          </View>
        </View>
        {startWithQr ? <Text className="text-body text-text-secondary">{payInstruction(installment)}</Text> : null}
        {basketId && basket ? (
          <Text className="text-body text-text-secondary">
            One payment for {allGroupsPhrase(basket)}.
          </Text>
        ) : null}
      </View>

      {correcting ? <ErrorState label="Payment needs correction" body={`${record?.rejectionReason || "Your receipt was rejected."} Check the existing transfer before paying again.`} /> : null}
      {settingsError ? <ErrorState label="QR unavailable" body={settingsError} onRetry={() => void loadSettings()} /> : null}
      <QrButton label={!settings && !settingsError ? "Loading payment QR…" : "Show payment QR"} disabled={!settings || frozen || dueMinor === null} onPress={() => setShowQr(true)} />
      <QrPaySheet open={showQr} onClose={() => setShowQr(false)} downpaymentMinor={dueMinor} downpaymentPercent={downpaymentPercentOf(order)} paymentKind={installment === "balance" ? "final" : "initial"} imageUrl={paymentQrFromSettings(settings)?.imageUrl} />

      <PaymentProofRow compact state={proof.state} reading={ocrReading} disabled={frozen}
        error={touched && !proof.state.fileId ? "Add the receipt screenshot from your wallet to continue." : null}
        onPick={() => void proof.pick()} onView={() => setViewingProof(true)} onReset={proof.reset} onRetry={() => void proof.retry()} />
      <FormField label="Payment reference" error={touched && !check.ok && !ocrReading ? check.reason : null}
        helper={ocrReading ? OCR_READING : proof.ocr.status === "unreadable" ? OCR_UNREADABLE : "Check this number against your receipt. You can correct any digit before sending."}>
        <TextField value={reference} onChangeText={setReference} onBlur={() => setTouched(true)}
          accessibilityLabel="Payment reference" placeholder="Reference from your receipt" autoCapitalize="characters" autoCorrect={false} maxLength={64} editable={!frozen} />
      </FormField>
      {error ? <ErrorState label="Not sent" body={error} /> : null}
      <ReviewButton label={busy ? "Sending receipt…" : ocrReading ? "Reading the reference…" : "Review payment details"}
        disabled={frozen || ocrReading || proof.state.phase === "sending"}
        onPress={() => { setTouched(true); if (ready) setConfirming(true); }} />
      <Text className="text-caption text-text-secondary">
        Uploading a receipt does not confirm payment. {afterPayCopy(installment, order)}
      </Text>

      <ConfirmDialog visible={confirming} question="Send this payment for checking?"
        body={`Amount: ${dueMinor !== null ? formatPhp(dueMinor) : "—"}. Reference: ${reference.trim()}. Confirm that this matches your receipt. Operations still needs to verify the transfer.`}
        confirmLabel="Send receipt for checking" cancelLabel="Edit details" busy={busy}
        onConfirm={() => void submit()} onCancel={() => { if (!busy) setConfirming(false); }} />
      <ReceiptProofViewer visible={viewingProof} uri={proof.state.localUri} label="Payment receipt" onClose={() => setViewingProof(false)} />
    </View>
  );
}

/**
 * The wait between sending a reference and Operations confirming it.
 *
 * A real state a person sits in, so it gets a real card rather than silence —
 * what was sent, when, and what happens when it clears.
 */
export function PaymentUnderReviewCard({
  order,
  installment,
  basket,
}: {
  order: Order;
  installment: InstallmentCode;
  /** A multi-shop basket's one payment: its total is what was sent. */
  basket?: Basket | null;
}) {
  const record = paymentInstallment(order, installment);
  const sentMinor = order.basketId
    ? (basket?.totalMinor ?? null)
    : (record?.amountMinor ?? null);

  return (
    <View className="gg-card gap-4">
      {/* No status chip: the order header above already carries this state
          once, and a screen that says it twice reads as a draft. */}
      <View className="gap-2">
        <Text className="text-h3 text-text-primary">
          We are checking your {installment === "balance" ? "balance payment" : paysInFull(order) ? "payment" : "downpayment"}.
        </Text>
        <Text className="text-body text-text-secondary">{MANUAL_CONFIRMATION_NOTICE}</Text>
      </View>

      <View className="gg-panel">
        <SpecRow label={submittedAmountLabel(installment, order)} value={
          sentMinor != null ? formatPhp(sentMinor) : "—"
        } whole />
        {order.basketId && basket ? (
          <SpecRow label="Covers" value={capitalize(allGroupsPhrase(basket))} />
        ) : null}
        <SpecRow label="Reference you sent" value={record?.reference || "—"} />
      </View>

      <Text className="text-caption text-text-muted">
        {afterPayCopy(installment, order)} You get a notification either way, so there is nothing to
        watch here.
      </Text>
    </View>
  );
}

/** "All 3 parts of this order" — a phrase that starts a value. */
function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
