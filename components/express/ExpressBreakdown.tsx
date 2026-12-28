import { useState } from "react";
import { Text, View } from "react-native";

import { MemberPerkNote } from "@/components/MemberParts";
import { PrintSticker } from "@/components/PrintSticker";
import { Pressable } from "@/components/Pressable";
import { ServiceFeeRow } from "@/components/ServiceFeeRow";
import { VoucherCodeField } from "@/components/VoucherCodeField";
import * as api from "@/lib/api";
import { expressSplit } from "@/lib/expressMoneySplit";
import { memberPerkLabel, memberPerkOf } from "@/lib/memberships";
import { EXPRESS_SERVICE_FEE_LABEL, expressShowsServiceFee } from "@/lib/serviceFee";
import { voucherDisplayName } from "@/lib/vouchers";
import { useVouchers } from "@/store/vouchers";

export function MoneyLine({
  label,
  value,
  strong = false,
  off = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
  /** Something GRIDGO took off the total. */
  off?: boolean;
}) {
  const ink = off ? "text-success" : "text-text-primary";
  return (
    <View className="flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-0.5">
      <Text className={strong ? "min-w-0 shrink text-body font-bold text-text-primary" : "min-w-0 shrink text-body text-text-secondary"}>
        {label}
      </Text>
      <Text className={strong ? "ml-auto text-right text-body font-bold text-text-primary" : `ml-auto text-right text-body ${ink}`}
        style={{ fontVariant: ["tabular-nums"] }}
      >
        {value}
      </Text>
    </View>
  );
}

type Props = {
  cartId: string;
  quote: api.ExpressQuote;
  delivery: boolean;
  group?: boolean;
  payLater?: boolean;
  disabled: boolean;
  current: () => boolean;
  onSending?: (voucherId: string | null) => void;
  onChange: (quote: api.ExpressQuote, voucherId: string | null) => void;
};

const money = (value: number | null | undefined) => value == null ? "—" : api.formatPhp(value);

/** The same authoritative quote and voucher actions for one person or a group. */
export function ExpressBreakdown({ cartId, quote, delivery, group, payLater, disabled, current, onSending, onChange }: Props) {
  const pending = useVouchers((state) => state.changingCartId === cartId);
  const notice = useVouchers((state) => state.codeNotice?.cartId === cartId ? state.codeNotice : null);
  const locked = disabled || pending;
  const [codeOpen, setCodeOpen] = useState(false);
  const voucherOff = quote.voucherDiscountMinor ?? 0;
  const orgOff = quote.organizationDiscountMinor ?? 0;
  const split = expressShowsServiceFee(quote.gridgoFeeMinor)
    ? expressSplit({ printingMinor: quote.printingMinor, feeMinor: quote.gridgoFeeMinor, totalMinor: quote.clientItemSubtotalMinor })
    : null;
  const change = async (code: string | null) => {
    if (locked) return false;
    return useVouchers.getState().changeCartVoucher({
      cartId, current, sending: onSending, choice: code == null ? null : { code },
      adopt: (cart, voucherId) => {
        if (cart.clientQuote) onChange(cart.clientQuote, voucherId);
      },
    });
  };

  return (
    <View className="gap-1">
      {split ? (
        <>
          <MoneyLine label="Printing" value={api.formatPhp(split.printingMinor)} />
          <ServiceFeeRow label={EXPRESS_SERVICE_FEE_LABEL} amountMinor={split.feeMinor} rateBps={null} divider={false} compact showInfoIcon />
        </>
      ) : (
        <MoneyLine label="Printing" value={money(quote.clientItemSubtotalMinor)} />
      )}
      {delivery ? <MoneyLine label={group ? "Delivery, once" : "Delivery"} value={money(quote.deliveryFeeMinor)} /> : null}
      {orgOff > 0 ? <MoneyLine label="Organization discount" off value={`−${api.formatPhp(orgOff)}`} /> : null}
      {memberPerkOf(quote) > 0 ? (
        <MoneyLine label={memberPerkLabel(quote)} value={`−${api.formatPhp(memberPerkOf(quote))}`} off />
      ) : null}
      {voucherOff > 0 ? (
        <>
          <MoneyLine label={voucherDisplayName(quote.voucher?.name)} value={`−${api.formatPhp(voucherOff)}`} off />
          <Pressable
            onPress={() => void change(null)}
            disabled={locked}
            accessibilityRole="button"
            accessibilityLabel="Remove voucher"
            accessibilityState={{ busy: pending, disabled: locked }}
            className="gg-touch self-end justify-center px-1"
          >
            <Text className="text-button text-text-primary">{pending ? "Removing…" : "Remove voucher"}</Text>
          </Pressable>
          {notice && !notice.ok ? <Text accessibilityRole="alert" className="text-caption text-error">{notice.text}</Text> : null}
        </>
      ) : null}
      <View className="my-1 h-px bg-outline-subtle" />
      <MoneyLine label="Total" value={money(quote.totalMinor)} strong />
      <MemberPerkNote source={quote} />
      {!payLater && quote.downpaymentMinor != null && quote.totalMinor != null && quote.downpaymentMinor !== quote.totalMinor ? (
        <MoneyLine label="Pay now" value={api.formatPhp(quote.downpaymentMinor)} />
      ) : null}
      {voucherOff > 0 ? null : group && !codeOpen && !notice ? (
        <Pressable
          className="gg-touch flex-row items-center gap-2 self-start"
          onPress={() => setCodeOpen(true)}
          disabled={locked}
          accessibilityRole="button"
          accessibilityState={{ expanded: false, disabled: locked }}
        >
          <PrintSticker name="gift" size={24} />
          <Text className="shrink text-button text-text-primary">Add a voucher code</Text>
        </Pressable>
      ) : (
        <View className="mt-2">
          <VoucherCodeField cartId={cartId} disabled={locked} onSubmit={change} label="Voucher code" />
        </View>
      )}
    </View>
  );
}
