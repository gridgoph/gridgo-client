import { VOUCHER_CASH_BLOCKED_TITLE } from "@/lib/voucherCashBlocked";
import { SlipMark } from "@/components/icons/OrderMarks";
import { useState } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { CircleCheck, Clock } from "lucide-react-native";
import Svg, { Line, Path } from "react-native-svg";

import { showsServiceFee } from "@/lib/serviceFee";
import { ServiceFeeRow } from "@/components/ServiceFeeRow";
import { GroupPlate } from "@/components/ShopGroupSection";
import { groupDateLine } from "@/lib/basketGroups";
import { VOUCHER_LABEL, VOUCHER_SHARE_LABEL, voucherAmount } from "@/lib/vouchers";
import { useThemeColors } from "@/hooks/useTheme";
import { formatPhp } from "@/lib/api";
import { MEMBER_PERK_LABEL, memberPerkLabel } from "@/lib/memberships";
import { discountAmount, ORGANIZATION_DISCOUNT_LABEL } from "@/lib/organization";
import { orderReference } from "@/lib/orderReference";
import {
  RECEIPT_BLURB,
  RECEIPT_HEADLINE,
  receiptDateLabel,
  receiptFulfilmentRow,
  receiptPaymentLine,
  receiptQuantityLabel,
  type ReceiptGroup,
  type ReceiptLine,
  type ReceiptView,
} from "@/lib/receipt";

type Props = {
  referenceCopy?: boolean;
  view: ReceiptView;
  /** Draw the tap-to-explain fee row; off when the platform hides the fee. */
  showServiceFee: boolean;
  /**
   * A short phone: tighter header and section spacing, and the invoice id as
   * one line of small metadata, so the total is in view at rest. Figures keep
   * their size.
   */
  compact?: boolean;
};

/** Figures line up down the slip, the way a till prints them. */
const FIGURES = { fontVariant: ["tabular-nums" as const] };

/** One tooth of the torn edge, in px. */
const TOOTH_WIDTH = 12;
const TOOTH_DEPTH = 6;

/**
 * The order summary, set as a printed slip.
 *
 * Paper-white on the canvas, closed by a torn edge, with perforation rules
 * between its sections — the anatomy of a till slip, drawn from the app's own
 * tokens and type so it reads as GRIDGO's rather than a stock receipt. Every
 * figure is the order's own: its lines, printing with the fee inside it,
 * delivery, the total, where the payment stands, the reference and the date.
 *
 * It is an acknowledgement. The fine print at the foot says so, because
 * GRIDGO issues no official receipt during the pilot.
 *
 * Static on purpose: `PrintedReceipt` moves it; this only draws it.
 */
export function ReceiptSlip({ view, showServiceFee, compact = false, referenceCopy = false }: Props) {
  const colors = useThemeColors();
  const date = receiptDateLabel(view.issuedAt);
  const reference = orderReference(view.orderId);
  const paymentLine = receiptPaymentLine(view);
  const confirmed = view.paymentStatus === "confirmed" || view.paymentStatus === "voucher";

  return (
    <View testID="receipt-slip">
      <View
        className={
          compact
            ? "gap-3 border-x border-outline bg-surface px-5 pb-4 pt-4"
            : "gap-4 border-x border-outline bg-surface px-5 pb-5 pt-6"
        }
      >
        <View className={compact ? "items-center gap-2" : "items-center gap-3"}>
          <SlipMark />
          <View className={compact ? "items-center" : "items-center gap-1"}>
            <Text className="text-h3 text-text-primary" accessibilityRole="header">{referenceCopy ? RECEIPT_HEADLINE : "Order summary"}</Text>
            <Text className="text-caption text-text-muted">GRIDGO, Davao City</Text>
          </View>
        </View>

        <Perforation />

        <View className={compact ? "gap-1" : "gap-1.5"}>
          {reference ? <SlipRow label="Order" value={`#${reference}`} /> : null}
          {date ? <SlipRow label="Date" value={date} /> : null}
          {view.invoiceNumber ? (
            compact && !referenceCopy ? (
              <InvoiceMeta value={view.invoiceNumber} />
            ) : (
              <SlipRow label="Invoice" value={view.invoiceNumber} />
            )
          ) : null}
        </View>

        {view.groups ? (
          /*
            One receipt, a section per shop group (gridgo-api#117): what each
            shop printed and its own delivery, under the same plate letter the
            client saw at checkout. The figures below add them up.
          */
          view.groups.map((group) => (
            <View key={group.orderId} className={compact ? "gap-3" : "gap-4"}>
              <Perforation />
              <SlipGroup group={group} />
            </View>
          ))
        ) : view.lines.length ? (
          <>
            <Perforation />
            <View className={compact ? "gap-2" : "gap-3"}>
              {view.lines.map((line) => (
                <SlipLine key={line.id} line={line} />
              ))}
            </View>
          </>
        ) : null}

        <Perforation />

        <View className={compact ? "gap-1" : "gap-1.5"}>
          <SlipRow label="Printing" value={formatPhp(view.money.printingMinor)} />
          {showServiceFee && showsServiceFee(view.money) ? (
            <ServiceFeeRow
              compact
              explainOnly
              divider={false}
              rateBps={view.money.serviceFeeRateBps}
            />
          ) : null}
          {view.money.organizationDiscountMinor ? (
            <SlipRow
              label={ORGANIZATION_DISCOUNT_LABEL}
              value={discountAmount(view.money.organizationDiscountMinor)}
            />
          ) : null}
          {view.money.memberPerkMinor ? (
            <SlipRow label={memberPerkLabel(view.money)} value={discountAmount(view.money.memberPerkMinor)} />
          ) : null}
          {view.money.voucherDiscountMinor ? (
            <SlipRow label={VOUCHER_LABEL} value={voucherAmount(view.money.voucherDiscountMinor)} />
          ) : null}
          <SlipRow {...receiptFulfilmentRow(view.money, view.groups ?? 0)} />
        </View>

        <View
          className={
            compact
              ? "gap-1.5 border-t-2 border-text-primary pt-2"
              : "gap-2 border-t-2 border-text-primary pt-3"
          }
        >
          <View className="flex-row flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <Text className="text-body-lg font-bold text-text-primary">Total</Text>
            <Text className="text-h2 font-bold text-text-primary" style={FIGURES}>
              {formatPhp(view.money.totalMinor)}
            </Text>
          </View>
          {view.cashBlockedLine ? (
            <View className="gap-1" testID="receipt-cash-blocked">
              <Text className="text-body font-bold text-text-primary">{VOUCHER_CASH_BLOCKED_TITLE}</Text>
              <Text className="text-caption text-text-secondary">{view.cashBlockedLine}</Text>
            </View>
          ) : paymentLine ? (
            <View
              className="flex-row items-center gap-2"
              accessible
              accessibilityLabel={paymentLine}
            >
              {confirmed ? (
                <CircleCheck size={16} color={colors.success} strokeWidth={2.25} aria-hidden />
              ) : (
                <Clock size={16} color={colors.info} strokeWidth={2.25} aria-hidden />
              )}
              <Text className="shrink text-caption text-text-secondary">{paymentLine}</Text>
            </View>
          ) : null}
          {!view.cashBlockedLine && !view.cashLine && view.paymentReference ? (
            <SlipRow label="QR reference" value={view.paymentReference} />
          ) : referenceCopy && !paymentLine ? (
            <SlipRow label="Payment reference" value="Waiting on your QR receipt" />
          ) : null}
        </View>

        <Perforation />

        <Text className="text-center text-caption text-text-secondary">{RECEIPT_BLURB}</Text>
      </View>
      <TornEdge />
    </View>
  );
}

function SlipLine({ line }: { line: ReceiptLine }) {
  return (
    <View className="flex-row items-start justify-between gap-4">
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-body font-medium text-text-primary">{line.name}</Text>
        <Text className="text-caption text-text-muted" style={FIGURES}>
          {receiptQuantityLabel(line.quantity)}
        </Text>
      </View>
      <Text className="text-body text-text-primary" style={FIGURES}>
        {line.amountLabel}
      </Text>
    </View>
  );
}

/**
 * One group's section: its plate, label and date, its lines, its own delivery
 * and what the group came to. A group stopped since is marked here, beside
 * figures that stay as they were paid.
 */
function SlipGroup({ group }: { group: ReceiptGroup }) {
  return (
    <View className="gap-3" testID={`receipt-group-${group.letter}`}>
      <View className="flex-row items-center gap-2">
        <GroupPlate letter={group.letter} size="sm" />
        <View className="min-w-0 flex-1">
          <Text className="text-body font-bold text-text-primary">{group.label}</Text>
          <Text className="text-caption text-text-secondary">{groupDateLine(group.deadline)}</Text>
        </View>
        <Text className="text-body font-medium text-text-primary" style={FIGURES}>
          {formatPhp(group.totalMinor)}
        </Text>
      </View>
      {group.cashLine ? <Text className="text-caption text-text-secondary">{group.cashLine}</Text> : null}
      {group.stopped ? (
        <Text className="text-caption text-text-secondary">{group.stopped}</Text>
      ) : null}
      {group.lines.map((line) => (
        <SlipLine key={line.id} line={line} />
      ))}
      <SlipRow
        label="Delivery"
        value={group.deliveryFeeMinor === 0 ? "None" : formatPhp(group.deliveryFeeMinor)}
      />
      {group.organizationDiscountMinor ? (
        <SlipRow
          label={ORGANIZATION_DISCOUNT_LABEL}
          value={discountAmount(group.organizationDiscountMinor)}
        />
      ) : null}
      {group.memberPerkMinor ? (
        <SlipRow label={MEMBER_PERK_LABEL} value={discountAmount(group.memberPerkMinor)} />
      ) : null}
      {group.voucherDiscountMinor ? (
        <SlipRow label={VOUCHER_SHARE_LABEL} value={voucherAmount(group.voucherDiscountMinor)} />
      ) : null}
    </View>
  );
}

/**
 * The invoice id on a compact slip: small metadata on one line. It is a
 * reference to quote, not a figure to read, and at body size it wrapped.
 */
function InvoiceMeta({ value }: { value: string }) {
  return (
    <View className="flex-row items-baseline justify-between gap-3" accessible accessibilityLabel={`Invoice ${value}`}>
      <Text className="text-caption text-text-muted">Invoice</Text>
      <Text
        className="shrink text-right text-caption text-text-secondary"
        style={FIGURES}
        numberOfLines={1}
        ellipsizeMode="middle"
      >
        {value}
      </Text>
    </View>
  );
}

/** Label left, figure right, no rule: slips are set dense. */
function SlipRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <Text className="text-body text-text-secondary">{label}</Text>
      <Text className="shrink text-right text-body text-text-primary" style={FIGURES}>
        {value}
      </Text>
    </View>
  );
}

/** A perforation rule between sections. */
function Perforation() {
  const colors = useThemeColors();
  return (
    <Svg height={2} width="100%" aria-hidden>
      <Line
        x1={1}
        y1={1}
        x2="100%"
        y2={1}
        stroke={colors.outline}
        strokeWidth={1.5}
        strokeDasharray="2 5"
        strokeLinecap="round"
      />
    </Svg>
  );
}

/**
 * The foot of the slip, torn off: a row of teeth in paper, outlined to meet
 * the side rules. Tooth count comes from the measured width so the teeth never
 * stretch.
 */
function TornEdge() {
  const colors = useThemeColors();
  const [width, setWidth] = useState(0);
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);
  const { fill, stroke } = tornEdgePaths(width);

  return (
    <View onLayout={onLayout} style={{ height: TOOTH_DEPTH + 1 }} aria-hidden>
      {width > 0 ? (
        <Svg width={width} height={TOOTH_DEPTH + 1}>
          <Path d={fill} fill={colors.surface} />
          <Path d={stroke} fill="none" stroke={colors.outline} strokeWidth={1} strokeLinejoin="round" />
        </Svg>
      ) : null}
    </View>
  );
}

/** The teeth as a filled shape and as the outline along their points. */
function tornEdgePaths(width: number): { fill: string; stroke: string } {
  if (width <= 0) return { fill: "", stroke: "" };
  const teeth = Math.max(1, Math.round(width / TOOTH_WIDTH));
  const tooth = width / teeth;
  const points: string[] = [];
  for (let i = 0; i < teeth; i += 1) {
    const left = i * tooth;
    points.push(`L${(left + tooth / 2).toFixed(2)} ${TOOTH_DEPTH}`);
    points.push(`L${Math.min(width - 0.5, left + tooth).toFixed(2)} 0`);
  }
  const teethPath = points.join(" ");
  return {
    fill: `M0 0 L0.5 0 ${teethPath} L${width} 0 Z`,
    stroke: `M0.5 0 ${teethPath}`,
  };
}
