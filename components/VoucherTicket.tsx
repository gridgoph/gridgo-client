import { useState, type ReactNode } from "react";
import { Text, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import { QuickActionIcon } from "@/components/QuickActionIcon";
import { SecondaryButton } from "@/components/SecondaryButton";
import Svg, { Line } from "react-native-svg";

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

export const NOTCH = 16;
const DELIVERY_NOTE = "See your savings at checkout on eligible deliveries.";

/**
 * One voucher, drawn as what it is: a tear-off ticket.
 *
 * The stub on the left carries the amount, the perforation carries the cut,
 * and the body says what it is, the exact moment it ends and how long that is
 * from now. It is the same paper language as the printed receipt, so a
 * voucher reads as something GRIDGO handed over rather than a banner.
 *
 * Monochrome on purpose. The only colour is the countdown's, and only once it
 * matters — amber under two days, red under one — always with an icon and the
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
  const { width, fontScale } = useWindowDimensions();
  const [tear, setTear] = useState(0);
  const amount = voucher.kind === "delivery_reward" ? null : stubAmount(voucher.valueMinor);
  // Keep both the stub and the text readable on narrower screens.
  const stacked = width < 350 || fontScale > 1.25 || (amount?.length ?? 0) * 17 * fontScale + 254 > width;
  // One clock per ticket: a second hand under an hour, every 30 s otherwise.
  const [tick, setTick] = useState(30_000);
  const now = useServerNow(tick);
  const remaining = msLeft(voucher.expiresAt, now);
  const nextTick = countdownTickMs(remaining);
  if (nextTick !== tick) setTick(nextTick);

  const state = voucherState(voucher, now, cartId);
  const live = state.kind === "ready" || state.kind === "held" || state.kind === "paused";
  const stateLine = voucherStateLine(state, voucher);
  const title = voucherTitle(voucher);
  const onStubLayout = (event: LayoutChangeEvent) => {
    const layout = event.nativeEvent.layout;
    setTear(stacked ? layout.height : layout.width);
  };

  return (
    <View className="overflow-hidden rounded-card border border-outline bg-surface" testID={`voucher-${voucher.id}`}>
      <View className="overflow-hidden">
        <View className={stacked ? "" : "flex-row"}>
          <View
            onLayout={onStubLayout}
            aria-hidden
            className={`min-w-24 items-center justify-center px-4 ${stacked ? "flex-row flex-wrap gap-2 py-3" : "py-5"} ${live ? "bg-surface-variant" : "bg-surface"}`}
          >
            {amount ? (
              <Text
                className={`shrink text-h1 font-bold ${live ? "text-text-primary" : "text-text-muted"}`}
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {amount}
              </Text>
            ) : <QuickActionIcon name="track" disabled={!live} size={40} />}
            {amount || (stacked && !/delivery reward/i.test(title)) ? (
              <Text className="shrink text-center text-caption text-text-secondary">{amount ? "voucher" : "Delivery reward"}</Text>
            ) : null}
          </View>

          {stacked ? <View aria-hidden className="border-t border-dashed border-outline" /> : <Perforation />}

          <View className={`min-w-0 gap-3 p-4 ${stacked ? "" : "flex-1"}`}>
            <View className="gap-1" accessible accessibilityLabel={ticketLabel(voucher, state, remaining)}>
              <Text className={`text-body-lg font-medium ${live ? "text-text-primary" : "text-text-secondary"}`}>{title}</Text>
              {live && !amount ? (
                <Text className="text-caption text-text-secondary">{DELIVERY_NOTE}</Text>
              ) : null}
              {live ? (
                <Text className="text-caption text-text-secondary">Expires {exactTime(voucher.expiresAt)}</Text>
              ) : null}
              <View className="mt-1 flex-row flex-wrap gap-2">
                <StateChip state={state} tone={expiryTone(remaining)} remaining={remaining} />
              </View>
              {stateLine ? <Text className="mt-1 text-caption text-text-muted">{stateLine}</Text> : null}
            </View>
            {action && live ? action : null}
          </View>
        </View>

        {/* The two half-circle bites where the stub tears off. */}
        {tear > 0 && stacked ? (
          <>
            <Notch left={-NOTCH / 2} top={tear - NOTCH / 2} color={colors.canvas} />
            <Notch right={-NOTCH / 2} top={tear - NOTCH / 2} color={colors.canvas} />
          </>
        ) : tear > 0 ? (
          <>
            <Notch left={tear - NOTCH / 2} top={-NOTCH / 2} color={colors.canvas} />
            <Notch left={tear - NOTCH / 2} bottom={-NOTCH / 2} color={colors.canvas} />
          </>
        ) : null}
      </View>

      {/* A survey reward carries its own code (gridgo-api SURVEY_API.md); copyable while it can be used. */}
      {voucher.code && live ? (
        <View className="border-t border-dashed border-outline p-3">
          <VoucherCodeRow code={voucher.code} />
        </View>
      ) : null}
    </View>
  );
}

/** "₱15.00 voucher, Soft-launch tester thanks. Expires … 1 day 6 h left." — one announcement. */
function ticketLabel(voucher: Voucher, state: VoucherState, remaining: number): string {
  const head = `${voucherDescription(voucher)}.`;
  switch (state.kind) {
    case "used":
      return `${head} Used.`;
    case "void":
      return `${head} Withdrawn by GRIDGO.`;
    case "expired":
      return `${head} Expired ${exactTime(voucher.expiresAt)}.`;
    default:
      return `${head}${voucher.kind === "delivery_reward" ? " " + DELIVERY_NOTE : ""} Expires ${exactTime(voucher.expiresAt)}. ${countdownLabel(remaining)}.${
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

/**
 * The tear line between stub and body.
 *
 * The line is absolutely placed so it takes the row's height and never gives
 * the row one. In flow, a percentage-tall Svg has nothing to be a percentage
 * of, and on Android it measured itself against the screen: one voucher became
 * a card running to the bottom of the page.
 */
export function Perforation() {
  const colors = useThemeColors();
  return (
    <View className="w-px self-stretch" aria-hidden>
      <Svg width={2} height="100%" style={{ position: "absolute", top: 0, bottom: 0, left: 0 }}>
        <Line
          x1={1}
          y1={10}
          x2={1}
          y2="100%"
          stroke={colors.outline}
          strokeWidth={1.5}
          strokeDasharray="2 5"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

export function Notch({ left, right, top, bottom, color }: { left?: number; right?: number; top?: number; bottom?: number; color: string }) {
  return (
    <View
      pointerEvents="none"
      aria-hidden
      className="absolute rounded-pill border border-outline"
      style={{ left, right, top, bottom, width: NOTCH, height: NOTCH, backgroundColor: color }}
    />
  );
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
