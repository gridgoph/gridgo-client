import { Stack, useRouter } from "expo-router";
import { useRef, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorState } from "@/components/ErrorState";
import { FormScreen } from "@/components/FormScreen";
import { OrderNotices } from "@/components/OrderNotices";
import { PrimaryButton } from "@/components/PrimaryButton";
import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import {
  VOUCHER_CASH_BLOCKED_HEADING,
  VOUCHER_CASH_CLOSE_LABEL,
  voucherCashClosable,
  type VoucherCashBlocked,
} from "@/lib/voucherCashBlocked";

/**
 * The order cannot be paid in cash or handed over (`lib/voucherCashBlocked.ts`).
 * GRIDGO's message, and — once GRIDGO opened the recovery — the one action
 * that ends it: Close order, through the shop recovery's refund call with
 * that recovery's id. It asks first, because closing cannot be undone.
 * Nothing here names a cash amount, the on-the-way tap, a PIN or a code.
 */
export function VoucherCashBlockedCard({
  order,
  blocked,
  onChanged,
}: {
  order: api.Order;
  blocked: VoucherCashBlocked;
  /** Re-read the order after closing it; the response is not the whole order. */
  onChanged: () => void;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key per attempt: a retry after a lost answer closes the same order once.
  const key = useRef<string | null>(null);
  const closable = voucherCashClosable(blocked);

  const close = async () => {
    if (!voucherCashClosable(blocked) || busy) return;
    setBusy(true);
    setError(null);
    try {
      key.current ??= api.newIdempotencyKey();
      const updated = await api.refundShopRecovery(order.id, blocked.recovery.id, key.current);
      key.current = null;
      setConfirming(false);
      // The existing recovery flow: a refund GRIDGO opened for it has its own page.
      if (updated?.refundRequestId) {
        router.push({ pathname: "/order/refund", params: { orderId: order.id, refundId: updated.refundRequestId } });
      }
    } catch (caught) {
      setConfirming(false);
      setError(userFacingError(caught, "The order was not closed. Check your connection and try again."));
    } finally {
      setBusy(false);
      onChanged();
    }
  };

  return (
    <View className="gap-4" testID="voucher-cash-blocked">
      <View className="gap-2">
        <Text accessibilityRole="header" className="text-h2 text-text-primary">
          {VOUCHER_CASH_BLOCKED_HEADING}
        </Text>
        <Text className="text-body text-text-secondary" accessibilityLiveRegion="polite">
          {blocked.message}
        </Text>
      </View>
      {error ? <ErrorState label="Not done" body={error} /> : null}
      {closable ? (
        <PrimaryButton label={busy ? "Closing…" : VOUCHER_CASH_CLOSE_LABEL} disabled={busy} onPress={() => setConfirming(true)} />
      ) : null}
      <ConfirmDialog
        visible={confirming}
        question="Close this order?"
        body="You pay nothing, and your voucher comes back if it has not expired. This cannot be undone."
        confirmLabel={VOUCHER_CASH_CLOSE_LABEL}
        cancelLabel="Go back"
        tone="destructive"
        busy={busy}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void close()}
      />
    </View>
  );
}

/**
 * The Express order screen while the order is blocked: it takes the place of
 * every stage panel (received, ready, on my way, the tracker summary), each of
 * which would otherwise show a cash amount, the on-the-way tap or the PIN.
 */
export function VoucherCashBlockedScreen({
  order,
  blocked,
  onChanged,
  onDetails,
  headerEscape,
}: {
  order: api.Order;
  blocked: VoucherCashBlocked;
  onChanged: () => void;
  onDetails: () => void;
  headerEscape: ReactNode;
}) {
  return (
    <View className="flex-1 bg-canvas">
      <Stack.Screen options={{ title: "Express order" }} />
      {headerEscape}
      <FormScreen contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 24 }}>
        <OrderNotices order={order} />
        <VoucherCashBlockedCard order={order} blocked={blocked} onChanged={onChanged} />
        <Pressable onPress={onDetails} accessibilityRole="link" className="min-h-11 items-center justify-center">
          <Text className="text-body text-text-secondary underline">Order details</Text>
        </Pressable>
      </FormScreen>
    </View>
  );
}
