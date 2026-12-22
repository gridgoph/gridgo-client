import { useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { QuickActionIcon } from "@/components/QuickActionIcon";
import { SecondaryButton } from "@/components/SecondaryButton";
import { TicketPaper } from "@/components/TicketPaper";

import { StatusChip, type StatusIconName, type StatusTone } from "@/components/StatusChip";
import { VoucherCodeRow } from "@/components/VoucherCodeRow";
import { useThemeColors } from "@/hooks/useTheme";
import { useServerNow } from "@/hooks/useVoucherClock";
import type { Voucher } from "@/lib/api";
import {
  countdownLabel,
  countdownTickMs,
  exactTime,
  expiryTone,
  msLeft,
  stubAmount,
  voucherDescription,
  voucherState,
  voucherStateLine,
  voucherTitle,
  type ExpiryTone,
  type VoucherState,
} from "@/lib/vouchers";

const DELIVERY_NOTE = "See your savings at checkout on eligible deliveries.";

/**
 * One voucher, drawn as what it is: a tear-off ticket.
 *
 * The stub carries the amount, the perforation carries the cut,
 * and the body says what it is, the exact moment it ends and how long that is
 * from now. It is the same paper language as the printed receipt, so a
 * voucher reads as something GRIDGO handed over rather than a banner.
 *
 * Always show an icon with the countdown and the remaining
 * time in words, so it reads in greyscale too. "Use now" is a plain control:
 * a wallet of three vouchers with three yellow buttons has no primary action.
 */
export function VoucherTicket({
  voucher,
  cartId = null,
  action,
}: {
  voucher: Voucher;
  /** The basket on this phone, so a voucher held for it says so. */
  cartId?: string | null;
  /** "Use now", "Apply" — whatever this voucher can do where it is shown. */
  action?: ReactNode;
}) {
  const colors = useThemeColors();
  const amount = voucher.kind === "delivery_reward" ? null : stubAmount(voucher.valueMinor);
  // One clock per ticket: a second hand under an hour, every 30 s otherwise.
  const [tick, setTick] = useState(30_000);
  const now = useServerNow(tick);
  const remaining = msLeft(voucher.expiresAt, now);
  const nextTick = countdownTickMs(remaining);
  if (nextTick !== tick) setTick(nextTick);

  const state = voucherState(voucher, now, cartId);
  const live = state.kind === "ready" || state.kind === "held" || state.kind === "paused";
  const stateLine = voucherStateLine(state, voucher, now);
  const expiry = exactTime(voucher.expiresAt, now);
  const title = voucherTitle(voucher);

  return (
    <View className="overflow-hidden rounded-card border border-outline bg-surface" testID={`voucher-${voucher.id}`}>
      <TicketPaper
        amount={amount}
        unit={amount ? "voucher" : /delivery reward/i.test(title) ? null : "Delivery reward"}
        icon={<QuickActionIcon name="track" disabled={!live} size={40} />}
        live={live}
        notchColor={colors.canvas}
      >
        <View className="gap-1" accessible accessibilityLabel={ticketLabel(voucher, state, remaining, expiry)}>
          <Text className={`text-body-lg font-medium ${live ? "text-text-primary" : "text-text-secondary"}`}>{title}</Text>
          {live && !amount ? (
            <Text className="text-caption text-text-secondary">{DELIVERY_NOTE}</Text>
          ) : null}
          {live ? (
            <Text className="text-caption text-text-secondary">Expires {expiry}</Text>
          ) : null}
          <View className="mt-1 flex-row flex-wrap gap-2">
            <StateChip state={state} tone={expiryTone(remaining)} remaining={remaining} />
          </View>
          {stateLine ? <Text className="mt-1 text-caption text-text-muted">{stateLine}</Text> : null}
        </View>
        {action && live ? action : null}
      </TicketPaper>

      {/* A survey reward carries its own code (gridgo-api SURVEY_API.md); copyable while it can be used. */}
      {voucher.code && live ? (
        <View className="border-t border-dashed border-outline p-3">
          <VoucherCodeRow key={voucher.code} code={voucher.code} />
        </View>
      ) : null}
    </View>
  );
}

/** "₱15.00 voucher, Soft-launch tester thanks. Expires … 1 day 6 h left." — one announcement. */
function ticketLabel(voucher: Voucher, state: VoucherState, remaining: number, expiry: string): string {
  const head = `${voucherDescription(voucher)}.`;
  switch (state.kind) {
    case "used":
      return `${head} Used.`;
    case "void":
      return `${head} Withdrawn by GRIDGO.`;
    case "expired":
      return `${head} Expired ${expiry}.`;
    default:
      return `${head}${voucher.kind === "delivery_reward" ? " " + DELIVERY_NOTE : ""} Expires ${expiry}. ${countdownLabel(remaining)}.${
        state.kind === "held" ? " Held for an order." : state.kind === "paused" ? " Paused by GRIDGO." : ""
      }`;
  }
}

const TONE: Record<ExpiryTone, { tone: StatusTone; icon: StatusIconName }> = {
  calm: { tone: "neutral", icon: "clock" },
  soon: { tone: "warning", icon: "clock" },
  urgent: { tone: "error", icon: "triangle-alert" },
  over: { tone: "neutral", icon: "clock" },
};

function StateChip({ state, tone, remaining }: { state: VoucherState; tone: ExpiryTone; remaining: number }) {
  switch (state.kind) {
    case "used":
      return <StatusChip tone="neutral" icon="circle-check" label="Used" />;
    case "void":
      return <StatusChip tone="neutral" icon="circle-x" label="Withdrawn" />;
    case "expired":
      return <StatusChip tone="neutral" icon="clock" label="Expired" />;
    default:
      return (
        <>
          <StatusChip tone={TONE[tone].tone} icon={TONE[tone].icon} label={countdownLabel(remaining)} />
          {state.kind === "held" ? <StatusChip tone="info" icon="clock" label="Held for an order" /> : null}
          {state.kind === "paused" ? <StatusChip tone="neutral" icon="circle-x" label="Paused" /> : null}
        </>
      );
  }
}

/** The plain control under a live ticket. Never yellow. */
export function TicketAction({
  label,
  onPress,
  disabled,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <SecondaryButton
      label={label}
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      className="self-start"
    />
  );
}
