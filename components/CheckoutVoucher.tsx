import { Building2, CircleCheck, Clock, Info, TicketPercent } from "lucide-react-native";
import { useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { SecondaryButton } from "@/components/SecondaryButton";
import { Pressable } from "@/components/Pressable";

import { StatusChip } from "@/components/StatusChip";
import { VoucherCodeField } from "@/components/VoucherCodeField";
import { useThemeColors } from "@/hooks/useTheme";
import { useServerNow } from "@/hooks/useVoucherClock";
import { formatPhp, type CartQuote, type FulfilmentMode, type Voucher } from "@/lib/api";
import {
  appliedNote,
  checkoutCandidates,
  checkoutVoucherView,
  countdownLabel,
  coversOrderTotal,
  exactTime,
  expiryTone,
  msLeft,
  voucherAmount,
  voucherDescription,
  voucherLabel,
  voucherRuleLine,
  voucherTitle,
} from "@/lib/vouchers";
import { useVouchers } from "@/store/vouchers";

type Props = {
  cartId: string | null;
  fulfillmentMode?: FulfilmentMode | null;
  quote: CartQuote | null | undefined;
  isOrganization: boolean;
  showServiceFee: boolean;
  busy: boolean;
  onApply: (voucherId: string) => void;
  onRemove: () => void;
  /** Adds a code to the wallet and applies it here; true when it went on. */
  onCode: (code: string) => Promise<boolean>;
};

/**
 * Checkout's voucher: what is on this order, and the way to change it.
 *
 * A fresh quote can pick the best eligible voucher automatically.
 * Clients can remove it or choose another. With an organization discount
 * that saves more, it keeps that one and says so. A code can still be typed
 * here, behind a quiet link — most orders have no code, and an open field on
 * every checkout reads as a step everyone must fill.
 */
export function CheckoutVoucher({ cartId, fulfillmentMode, quote, isOrganization, showServiceFee, busy, onApply, onRemove, onCode }: Props) {
  const colors = useThemeColors();
  const wallet = useVouchers((state) => state.list);
  const removedCarts = useVouchers((state) => state.removedCarts);
  const notice = useVouchers((state) => state.codeNotice?.cartId === cartId ? state.codeNotice : null);
  const now = useServerNow(30_000);
  const [codeOpen, setCodeOpen] = useState(false);
  const [othersOpen, setOthersOpen] = useState(false);
  const candidates = checkoutCandidates(wallet?.vouchers ?? null, cartId, now, fulfillmentMode);
  const view = checkoutVoucherView({
    quote,
    candidates,
    isOrganization,
    removed: cartId ? removedCarts.includes(cartId) : false,
  });
  const deliveryOnly = view.kind === "applied"
    ? view.voucher.kind === "delivery_reward"
    : view.kind !== "none" && view.candidates.every((item) => item.kind === "delivery_reward");
  const showCode = codeOpen || (view.kind === "none" && Boolean(notice));

  return (
    <View className="gap-3" testID="checkout-voucher">
      {view.kind === "applied" ? (
        <View className="gg-card-flush" testID="voucher-applied">
          <View className="flex-row items-start gap-3 p-4">
            <TicketMark live />
            <View className="min-w-0 flex-1 gap-1">
              <Text className="text-body-lg font-medium text-text-primary">{voucherTitle(view.voucher)}</Text>
              <View className="flex-row items-center gap-1.5" accessible accessibilityLabel={`Applied. ${formatPhp(view.amountMinor)} off this order`}>
                <CircleCheck size={16} color={colors.success} strokeWidth={2} aria-hidden />
                <Text className="shrink text-body font-medium text-success">{voucherAmount(view.amountMinor)} on this order</Text>
              </View>
              <Text className="text-caption text-text-secondary">{appliedNote(view)}</Text>
            </View>
          </View>
          <View className="flex-row items-center justify-between gap-3 border-t border-outline-subtle px-4 py-1">
            <Text className="min-w-0 flex-1 text-caption text-text-muted">One voucher per order.</Text>
            <Pressable
              onPress={onRemove}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Remove the voucher from this order"
              accessibilityState={{ disabled: busy }}
              className={busy ? "gg-touch gg-disabled items-center justify-center px-2" : "gg-touch items-center justify-center px-2"}
              style={({ pressed }) => (pressed && !busy ? { opacity: 0.6 } : undefined)}
            >
              <Text className="text-button text-text-primary underline">Remove</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {view.kind === "organization" ? (
        <View className="gg-panel flex-row gap-3" accessible testID="voucher-organization">
          <Building2 size={18} color={colors.textPrimary} strokeWidth={2} aria-hidden />
          <View className="min-w-0 flex-1 gap-1">
            <Text className="text-body font-medium text-text-primary">Your organization discount applies</Text>
            <Text className="text-caption text-text-secondary">
              It saves as much as or more than your {voucherLabel(view.candidates[0])} on this
              order, and the two never combine. The voucher stays in your wallet for another order.
            </Text>
          </View>
        </View>
      ) : null}

      {view.kind === "waiting" ? (
        <View className="gg-panel flex-row gap-3" accessible testID="voucher-waiting">
          <Clock size={18} color={colors.textSecondary} strokeWidth={2} aria-hidden />
          <Text className="min-w-0 flex-1 text-caption text-text-secondary">
            {view.candidates.length === 1
              ? view.candidates[0].kind === "delivery_reward"
                ? "Delivery savings appear once GRIDGO has your total."
                : `Your ${voucherLabel(view.candidates[0])} comes off once GRIDGO has your total.`
              : "Your vouchers can be used once GRIDGO has your total."}{" "}
            Finish the steps above first.
          </Text>
        </View>
      ) : null}

      {view.kind === "choose" ? (
        <View className="gap-2" testID="voucher-choose">
          <View className="flex-row items-start gap-2">
            <Info size={16} color={colors.info} strokeWidth={2} aria-hidden />
            <Text className="min-w-0 flex-1 text-body text-text-secondary">
              {view.removed
                ? "You took the voucher off this order. Add it back if you change your mind."
                : `You have ${view.candidates.length} vouchers. Choose the one for this order — one voucher per order.`}
            </Text>
          </View>
          {view.candidates.map((voucher) => (
            <VoucherChoice key={voucher.id} voucher={voucher} now={now} busy={busy} onApply={() => onApply(voucher.id)} />
          ))}
        </View>
      ) : null}

      {/*
        Others in the wallet stay folded: the order already has its voucher,
        and a list of alternatives under it reads as more to decide.
      */}
      {view.kind === "applied" && view.others.length ? (
        othersOpen ? (
          <View className="gap-2">
            <Text className="text-caption text-text-muted">Use a different voucher instead:</Text>
            {view.others.map((voucher) => (
              <VoucherChoice key={voucher.id} voucher={voucher} now={now} busy={busy} label="Use instead" onApply={() => onApply(voucher.id)} />
            ))}
          </View>
        ) : (
          <Pressable
            onPress={() => setOthersOpen(true)}
            accessibilityRole="button"
            accessibilityState={{ expanded: false }}
            accessibilityLabel={`Use a different voucher. ${view.others.length} more in your wallet`}
            className="gg-touch flex-row items-center gap-2 rounded-field border border-outline-subtle bg-surface px-3 py-3"
            style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
          >
            <Text className="shrink text-button text-text-primary">
              Use a different voucher ({view.others.length} more)
            </Text>
          </Pressable>
        )
      ) : null}

      {showCode ? (
        <VoucherCodeField cartId={cartId} disabled={busy} onSubmit={onCode} />
      ) : (
        <Pressable
          onPress={() => setCodeOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Add a voucher code"
          className="gg-touch flex-row items-center gap-2 rounded-field border border-outline-subtle bg-surface px-3 py-3"
          style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
        >
          <TicketPercent size={16} color={colors.textPrimary} strokeWidth={2} aria-hidden />
          <Text className="shrink text-button text-text-primary">
            {view.kind === "none" ? "Have a voucher code?" : "Add a code"}
          </Text>
        </Pressable>
      )}

      {notice && !showCode ? (
        <Text className={`text-caption ${notice.ok ? "text-success" : "text-error"}`} accessibilityLiveRegion="polite">
          {notice.text}
        </Text>
      ) : null}

      {view.kind !== "none" && !deliveryOnly ? <Text className="text-caption text-text-muted">{voucherRuleLine(showServiceFee, view.kind === "applied" && coversOrderTotal(view.voucher))}</Text> : null}
    </View>
  );
}

/** A voucher the client can put on this order. */
function VoucherChoice({
  voucher,
  now,
  busy,
  label = "Apply",
  onApply,
}: {
  voucher: Voucher;
  now: number;
  busy: boolean;
  label?: string;
  onApply: () => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 350 || label === "Use instead";
  const title = voucherTitle(voucher);
  const benefit = voucherLabel(voucher);
  const description = voucherDescription(voucher);
  const remaining = msLeft(voucher.expiresAt, now);
  const tone = expiryTone(remaining);
  return (
    <View className={`gg-card-flush gap-3 p-3 ${stacked ? "" : "flex-row items-center"}`} testID={`voucher-choice-${voucher.id}`}>
      {!stacked ? <TicketMark live /> : null}
      <View
        className={`min-w-0 gap-1 ${stacked ? "" : "flex-1"}`}
        accessible
        accessibilityLabel={`${description}. Expires ${exactTime(voucher.expiresAt, now)}`}
      >
        <Text className="text-body font-medium text-text-primary">
          {voucher.kind === "delivery_reward" || title === benefit ? description : `${formatPhp(voucher.valueMinor)} · ${title}`}
        </Text>
        <Text className="text-caption text-text-muted">Expires {exactTime(voucher.expiresAt, now)}</Text>
        {tone === "soon" || tone === "urgent" ? (
          <View className="flex-row">
            <StatusChip
              tone={tone === "urgent" ? "error" : "warning"}
              icon={tone === "urgent" ? "triangle-alert" : "clock"}
              label={countdownLabel(remaining)}
            />
          </View>
        ) : null}
      </View>
      <SecondaryButton
        hug={!stacked}
        label={label}
        accessibilityLabel={`${label}: ${benefit}`}
        disabled={busy}
        onPress={onApply}
      />
    </View>
  );
}

/** The ticket's stub in miniature, so checkout's voucher reads as the one in the wallet. */
function TicketMark({ live }: { live: boolean }) {
  const colors = useThemeColors();
  return (
    <View className="h-10 w-10 items-center justify-center rounded-field bg-surface-variant" aria-hidden>
      <TicketPercent size={20} color={live ? colors.textPrimary : colors.textMuted} strokeWidth={2} />
    </View>
  );
}
