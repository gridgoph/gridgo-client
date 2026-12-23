import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Text, View } from "react-native";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { OrderDocumentState } from "@/components/OrderDocumentState";
import { FormScreen } from "@/components/FormScreen";
import { PrimaryButton } from "@/components/PrimaryButton";
import { RefundAccountFields } from "@/components/refund/RefundAccountFields";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { SkeletonList } from "@/components/Skeleton";
import * as api from "@/lib/api";
import { refundErrorMessage } from "@/lib/copy";
import { noCashRefund, replacementRefundView } from "@/lib/expressReplacement";
import { shopFailureRefundView } from "@/lib/heldPayment";
import { accountNameProblem, canReplaceDestination, destinationInput, missingDestination, refundDestinationLabel } from "@/lib/refunds";
import { useRefundDraft } from "@/store/refundDraft";
import { useSession } from "@/store/session";

/**
 * Change where a refund is sent.
 *
 * Allowed until Operations starts a transfer. A new account is checked
 * before anything is sent — including on a refund already approved — so the
 * screen says that before the button rather than after it.
 */
export default function RefundAccountScreen() {
  const { orderId, refundId } = useLocalSearchParams<{ orderId?: string; refundId?: string }>();
  const owner = useSession((state) => state.user?.id);
  if (typeof refundId !== "string" || !refundId.trim()) {
    return (
      <OrderDocumentState
        orderId={orderId}
        illustration="wallet"
        title="Incomplete refund link"
        body="Open the refund from the order to choose a receiving account."
      />
    );
  }
  return <ReceivingAccount key={JSON.stringify([owner, orderId, refundId])} orderId={orderId} refundId={refundId} />;
}

function ReceivingAccount({ orderId, refundId }: { orderId?: string; refundId: string }) {
  const router = useRouter();
  const [refund, setRefund] = useState<api.Refund | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [voucherRemedy, setVoucherRemedy] = useState(false);
  const [invalidLink, setInvalidLink] = useState(false);
  const [confirming, setConfirming] = useState<number | null>(null);
  const sequence = useRef(0);
  const focused = useRef(false);
  const scope = `account:${refundId}`;
  const bound = useRefundDraft((state) => state.scope === scope);

  const bind = useRefundDraft((state) => state.bind);
  const qr = useRefundDraft((state) => state.qr);
  const provider = useRefundDraft((state) => state.provider);
  // The name's verdict, never the name: a typed letter redraws only its field (C8).
  const nameProblem = useRefundDraft((state) => accountNameProblem(state.accountName));
  const owned = useRefundDraft((state) => state.ownershipConfirmed);
  const busy = useRefundDraft((state) => state.busy);
  const error = useRefundDraft((state) => state.error);

  const load = useCallback(async () => {
    const read = ++sequence.current;
    const draft = useRefundDraft.getState();
    if (draft.scope !== scope) return;
    const active = () => read === sequence.current && draft.generation === useRefundDraft.getState().generation;
    try {
      const result = await api.getRefund(refundId);
      if (!active()) return;
      if (result.id !== refundId || (orderId && result.orderId !== orderId)) {
        setInvalidLink(true);
        return;
      }
      // Only automatic replacement and shop-failure remedies omit a receiving QR.
      const order = noCashRefund(result) ? await api.getOrder(result.orderId) : null;
      if (!active()) return;
      setInvalidLink(false);
      setVoucherRemedy(!!order && (replacementRefundView(order, result) ?? shopFailureRefundView(order, result))?.noCash === true);
      setRefund(result);
      setLoadError(null);
    } catch (caught) {
      if (!active()) return;
      setLoadError(refundErrorMessage(caught, "Check your connection and try again."));
    }
  }, [orderId, refundId, scope]);

  useLiveRefresh(["orders", "claims", "payouts"], load, { refreshOnFocus: false });
  useFocusEffect(useCallback(() => {
    focused.current = true;
    bind(scope);
    void load();
    return () => {
      focused.current = false;
      sequence.current++;
      setConfirming(null);
    };
  }, [bind, load, scope]));

  const qrFileId = qr?.phase === "stored" ? qr.fileId : null;
  const missing =
    qr?.phase === "sending"
      ? "Wait for the QR to finish uploading."
      : missingDestination({ qrFileId, provider, accountNameProblem: nameProblem, ownershipConfirmed: owned });

  const save = async () => {
    const draft = useRefundDraft.getState();
    const input = destinationInput({ qrFileId, provider, accountName: draft.accountName, ownershipConfirmed: owned });
    if (!refund || voucherRemedy || !canReplaceDestination(refund) || !input || draft.busy || draft.scope !== scope
      || !focused.current || confirming !== refund.version || draft.qr !== qr || draft.provider !== provider || !draft.ownershipConfirmed) return;
    const current = () => draft.generation === useRefundDraft.getState().generation;
    draft.setBusy(true);
    draft.setError(null);
    try {
      await api.replaceRefundDestination(refund.id, { ...input, expectedVersion: refund.version }, draft.keyForSend(refund.version));
      if (!current()) return;
      setConfirming(null);
      draft.reset();
      if (focused.current) router.dismissTo({ pathname: "/order/refund", params: { orderId: refund.orderId, refundId } });
    } catch (caught) {
      if (!current()) return;
      setConfirming(null);
      useRefundDraft
        .getState()
        .setError(refundErrorMessage(caught, "The new account was not saved. Check your connection and try again."));
      if (focused.current) void load();
    } finally {
      if (current()) draft.setBusy(false);
    }
  };

  if (invalidLink) {
    return <OrderDocumentState illustration="wallet" title="Refund unavailable" body="Open the refund from the correct order." />;
  }
  if (loadError) {
    return (
      <OrderDocumentState orderId={orderId} title="Refund unavailable" body={loadError} onRetry={() => void load()} />
    );
  }

  if (!refund || !bound) {
    return (
      <FormScreen>
        <View className="gg-page gap-3 pt-4" accessibilityLabel="Loading your refund">
          <SkeletonList count={2} />
        </View>
      </FormScreen>
    );
  }

  if (voucherRemedy) {
    return (
      <OrderDocumentState orderId={refund.orderId} illustration="wallet" title="No QR needed"
        body="This order was paid with a voucher. No money will be sent to a receiving account." />
    );
  }

  if (!canReplaceDestination(refund)) {
    return (
      <OrderDocumentState
        orderId={refund.orderId}
        illustration="wallet"
        title="Receiving account locked"
        body="This refund can’t use a new account. Message GRIDGO if you need help."
      />
    );
  }

  const approved = refund.settlement != null;
  const confirmingAccount = confirming === refund.version && !missing;
  const review = approved
    ? "Your refund stays approved. Operations checks the new account before sending it."
    : "Operations checks the new account along with your request.";

  return (
    <FormScreen
      overlay={
        <ConfirmDialog
          visible={confirmingAccount}
          question={refund.destination ? "Replace the receiving account?" : "Use this receiving account?"}
          body={confirmingAccount ? `${refundDestinationLabel(provider, useRefundDraft.getState().accountName)}\n\n${review}` : ""}
          confirmLabel="Use this account"
          cancelLabel="Not yet"
          busy={busy}
          onConfirm={() => void save()}
          onCancel={() => setConfirming(null)}
        />
      }
      footer={
        <View className="gap-2 bg-surface px-4 pb-2 pt-3">
          {error ? <Text accessibilityRole="alert" className="text-body text-error">{error}</Text> : null}
          {missing && !busy && qr?.phase === "stored" ? <Text accessibilityLiveRegion="polite" className="text-caption text-text-secondary">{missing}</Text> : null}
          <PrimaryButton
            label={busy ? "Saving…" : "Use this account"}
            busy={busy}
            disabled={Boolean(missing) || busy}
            onPress={() => setConfirming(refund.version)}
          />
        </View>
      }
    >
      <View className="gg-page gap-4 pb-6 pt-2">
        <View className="gap-2">
          <Text accessibilityRole="header" className="text-h2 text-text-primary">
            {refund.destination ? "Change your receiving account" : "Add your receiving account"}
          </Text>
          <Text className="text-caption text-text-secondary">
            {approved
              ? "Your refund stays approved. Checking the new QR may take longer."
              : "Operations checks this QR before sending a refund."}{" "}
            {refund.destination ? "The old QR is kept on the record." : null}
          </Text>
        </View>
        <RefundAccountFields disabled={busy} />
      </View>
    </FormScreen>
  );
}
