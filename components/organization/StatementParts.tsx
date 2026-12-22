import { router } from "expo-router";
import { BadgePercent, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { SecondaryButton } from "@/components/SecondaryButton";
import { PrintSticker } from "@/components/PrintSticker";
import { Pressable } from "@/components/Pressable";

import { useThemeColors } from "@/hooks/useTheme";
import { formatPhp, type OrganizationStatement, type StatementRow } from "@/lib/api";
import {
  manilaDay,
  officerOfRecordName,
  orderCountLabel,
  periodRange,
  PERIOD_OPTIONS,
  savedLine,
  STATEMENT_NOTICE,
  type PeriodKind,
} from "@/lib/organization";
import { orderReference, orderReferenceSpoken } from "@/lib/orderReference";

/** This month / This quarter / Custom — one control, monochrome. */
export function PeriodSelector({
  kind,
  customLabel,
  onChange,
}: {
  kind: PeriodKind;
  /** "1 Sep – 15 Oct 2026" once a custom range is set. */
  customLabel: string | null;
  onChange: (kind: PeriodKind) => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const compact = width - 40 < 250 * fontScale;
  return (
    <View className="gap-2">
      <View
        className="flex-row gap-1"
        accessibilityRole="tablist"
      >
        {PERIOD_OPTIONS.map((option) => {
          const selected = option.kind === kind;
          return (
            <Pressable
              key={option.kind}
              onPress={() => onChange(option.kind)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={option.label}
              className={
                selected
                  ? "min-h-11 flex-1 items-center justify-center rounded-pill bg-accent py-1"
                  : "min-h-11 flex-1 items-center justify-center rounded-pill border border-outline bg-surface py-1"
              }
              style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
            >
              <Text
                className={
                  selected ? "text-center text-caption font-bold text-accent-on" : "text-center text-caption font-medium text-text-secondary"
                }
              >
                {compact && option.kind !== "custom" ? (option.kind === "this_month" ? "Month" : "Quarter") : option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {kind === "custom" && customLabel ? (
        <Pressable
          onPress={() => router.push("/statement-period")}
          accessibilityRole="button"
          accessibilityLabel={`Custom period ${customLabel}. Change dates`}
          className="gg-touch flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-field border border-outline px-3 py-2"
        >
          <Text className="text-body text-text-secondary">{customLabel}</Text>
          <View className="flex-row items-center gap-2">
            <PrintSticker name="events" size={25} />
            <Text className="shrink text-button text-text-primary">Change dates</Text>
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * The statement's head: what the organization spent in the period, how many
 * orders, and what the organization discount saved — drawn as a slip, with a
 * perforation above the line that says what it is not. "Not a tax document"
 * sits on the slip itself, where a treasurer photographing it cannot crop it
 * off by accident.
 */
export function StatementSummary({ statement }: { statement: OrganizationStatement }) {
  const colors = useThemeColors();
  const period = periodRange(statement.period.from, statement.period.to);
  return (
    <View className="overflow-hidden rounded-card border border-outline bg-surface" testID="statement-summary">
      <View className="gap-3 p-4">
        <View className="flex-row items-center gap-2">
          <PrintSticker name="receipt" size={28} />
          <Text className="min-w-0 flex-1 text-caption text-text-secondary">Closed orders · {period}</Text>
        </View>
        <View className="flex-row flex-wrap items-center justify-between gap-1" accessible accessibilityLabel={`Total spend ${formatPhp(statement.totalSpendMinor)}`}>
          <Text className="text-body text-text-secondary">Total spend</Text>
          <Text className="text-h2 text-text-primary" numberOfLines={1} adjustsFontSizeToFit>{formatPhp(statement.totalSpendMinor)}</Text>
        </View>
        {statement.orderCount > 0 ? <View className="flex-row flex-wrap gap-2 border-t border-outline-subtle pt-3">
          <View className="min-w-20 flex-1 gap-1" accessible accessibilityLabel={orderCountLabel(statement.orderCount)}>
            <Text className="text-h3 text-text-primary">{statement.orderCount}</Text>
            <Text className="text-caption text-text-muted">
              {statement.orderCount === 1 ? "Order" : "Orders"}
            </Text>
          </View>
          <View
            className="min-w-32 flex-1 gap-1"
            accessible
            accessibilityLabel={`Discount earned ${formatPhp(statement.discountEarnedMinor)}`}
          >
            <Text className="text-h3 text-text-primary" numberOfLines={1} adjustsFontSizeToFit>{formatPhp(statement.discountEarnedMinor)}</Text>
            <Text className="text-caption text-text-muted">Discount earned</Text>
          </View>
        </View> : <Text className="text-body text-text-secondary">No closed orders in this period</Text>}
        {statement.discountEarnedMinor > 0 ? (
          <View className="flex-row items-center gap-2">
            <BadgePercent size={16} color={colors.success} strokeWidth={2} aria-hidden />
            <Text className="min-w-0 flex-1 text-body text-success">
              {savedLine(statement.discountEarnedMinor)}
            </Text>
          </View>
        ) : null}
      </View>
      <View
        className="border-t border-dashed border-outline bg-surface-variant px-4 py-3"
        accessible
        accessibilityLabel={statement.notice || STATEMENT_NOTICE}
      >
        <Text className="text-body font-medium text-text-primary">Not a tax document</Text>
        <Text className="text-caption text-text-secondary">
          {(statement.notice || STATEMENT_NOTICE).replace(/^Not a tax document\.\s*/, "")}
        </Text>
      </View>
    </View>
  );
}

const PAGE_SIZE = 8;

/** The amount and date can wrap independently. Even a long product gets a full line. */
export function StatementLedger({ rows }: { rows: StatementRow[] }) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const remaining = rows.length - visibleCount;
  return (
    <View className="gap-3" testID="statement-ledger">
      <Text className="text-h3 text-text-primary" accessibilityRole="header">Closed orders</Text>
      <View className="gg-card-flush">
        {rows.slice(0, visibleCount).map((row, index) => (
          <LedgerRow key={row.orderId} row={row} divided={index > 0} />
        ))}
      </View>
      {remaining > 0 ? (
        <SecondaryButton
          label={`Show ${Math.min(PAGE_SIZE, remaining)} more ${remaining === 1 ? "order" : "orders"}`}
          onPress={() => setVisibleCount((shown) => shown + PAGE_SIZE)}
        />
      ) : null}
    </View>
  );
}

function LedgerRow({ row, divided }: { row: StatementRow; divided: boolean }) {
  const colors = useThemeColors();
  const officer = officerOfRecordName(row.officerOfRecord) ?? "Not recorded";
  const reference = orderReference(row.orderId) ?? row.orderId;
  const date = manilaDay(row.date) ?? row.date;
  const amount = formatPhp(row.amountMinor);
  const savings = row.organizationDiscountMinor > 0 ? `Saved ${formatPhp(row.organizationDiscountMinor)}` : "";
  const product = row.product || "Print order";
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/order/[id]", params: { id: row.orderId } })}
      accessibilityRole="button"
      accessibilityLabel={[date, product, amount, savings, orderReferenceSpoken(row.orderId), row.invoiceNumber && `Invoice ${row.invoiceNumber}`, `Officer: ${officer}`].filter(Boolean).join(". ")}
      accessibilityHint="Opens this order"
      className={divided ? "gap-1 border-t border-outline-subtle px-4 py-4" : "gap-1 px-4 py-4"}
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      <View className="flex-row items-center gap-2">
        <View className="min-w-0 flex-1 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <Text className="text-caption text-text-secondary">{date}</Text>
          <Text className="text-body font-bold text-text-primary">{amount}</Text>
        </View>
        <ChevronRight size={18} color={colors.textSecondary} aria-hidden />
      </View>
      <Text className="text-body font-medium text-text-primary">{product}</Text>
      {savings ? <Text className="text-caption text-success">{savings}</Text> : null}
      <Text className="text-caption text-text-secondary" textBreakStrategy="balanced" lineBreakStrategyIOS="standard">{reference}</Text>
      <Text className="text-caption text-text-secondary" textBreakStrategy="balanced" lineBreakStrategyIOS="standard">Invoice {row.invoiceNumber || "—"}</Text>
      <Text className="text-caption text-text-secondary">Officer: {officer}</Text>
    </Pressable>
  );
}
