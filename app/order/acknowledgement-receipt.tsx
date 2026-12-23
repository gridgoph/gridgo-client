import { useCallback, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { Info } from "lucide-react-native";

import { OrderDocumentState } from "@/components/OrderDocumentState";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SkeletonLine, SkeletonList } from "@/components/Skeleton";
import { SpecRow } from "@/components/SpecRow";
import { useSession } from "@/store/session";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { formatPhp } from "@/lib/api";
import {
  ACK_RECEIPT_TITLE,
  downloadAcknowledgementReceipt,
  issuedStamp,
  lineDetail,
  NOT_OFFICIAL_RECEIPT,
  paymentHeading,
  paymentRows,
  receiptAbsence,
  receiptAdjustments,
  receiptPaidWords,
  receiptReadError,
  receiptSigningWords,
  receiptStage,
} from "@/lib/acknowledgementReceipt";
import { deliveryLabel, groupTag } from "@/lib/basketGroups";
import { orderReference } from "@/lib/orderReference";

type Read =
  | { kind: "loading" }
  | { kind: "issued"; receipt: api.AcknowledgementReceipt; order: api.Order | null }
  | { kind: "absent"; order: api.Order }
  | { kind: "error"; error: unknown };

/**
 * The delivery acknowledgement receipt (gridgo-rider#152): what GRIDGO
 * delivered to the client's door and what they paid, numbered in
 * GRIDGO's one AR series, signed on the rider's phone at the door (or, for an
 * older delivery, on the rider's paper copy). This is the client's own copy,
 * with a PDF to keep. It is never an official
 * receipt, and GRIDGO's note saying so is always drawn as sent.
 */
export default function AcknowledgementReceiptScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const owner = useSession((state) => state.user?.id);
  if (!orderId) {
    return <OrderDocumentState title="Incomplete receipt link" body="Open the order to see its delivery receipt." />;
  }
  return <DeliveryReceipt key={JSON.stringify([owner, orderId])} orderId={orderId} />;
}

function DeliveryReceipt({ orderId }: { orderId: string }) {
  const savingPDF = useRef(false);
  const [read, setRead] = useState<Read>({ kind: "loading" });
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const sequence = useRef(0);

  const load = useCallback(async () => {
    const at = ++sequence.current;
    try {
      // The order says why a receipt is missing and which shop group this is.
      // A failed order read costs only that, never a receipt GRIDGO sent.
      const [receipt, order] = await Promise.all([
        api.getAcknowledgementReceipt(orderId),
        api.getOrder(orderId).then((value) => ({ value }), (error: unknown) => ({ error })),
      ]);
      if (at !== sequence.current) return;
      const current = "value" in order ? order.value : null;
      if (receipt) setRead({ kind: "issued", receipt, order: current });
      else if (current) setRead({ kind: "absent", order: current });
      else setRead({ kind: "error", error: "error" in order ? order.error : null });
    } catch (error) {
      if (at !== sequence.current) return;
      setRead({ kind: "error", error });
    }
  }, [orderId]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        sequence.current++;
      };
    }, [load]),
  );
  // Issued at the door: GRIDGO's order and inbox events land it here unasked.
  useLiveRefresh(["orders", "notifications"], load, { refreshOnFocus: false });

  if (read.kind === "loading") {
    return (
      <Screen edges={["left", "right", "bottom"]}>
        <View className="gg-page gap-4 pt-4">
          <SkeletonLine width="w-3/5" height="h-7" />
          <SkeletonLine width="w-4/5" />
          <SkeletonList count={3} />
        </View>
      </Screen>
    );
  }

  if (read.kind === "error") {
    const missing = read.error instanceof api.ApiError && read.error.status === 404;
    const forbidden = read.error instanceof api.ApiError && read.error.status === 403;
    return (
      <OrderDocumentState
        orderId={missing || forbidden ? undefined : orderId}
        {...receiptReadError(read.error)}
        onRetry={missing ? undefined : () => {
          setRead({ kind: "loading" });
          void load();
        }}
      />
    );
  }

  if (read.kind === "absent") {
    const stage = receiptStage(read.order);
    return (
      <OrderDocumentState
        orderId={orderId}
        {...receiptAbsence(read.order)}
        waiting={stage === "at_door" || stage === "before_door"}
        showReceipt={stage === "pickup" || stage === "delivered"}
      />
    );
  }

  const { receipt, order } = read;
  const group = order ? groupTag(order) : null;
  const paidWords = receiptPaidWords(receipt.payments, order);
  const signing = receiptSigningWords(receipt, order);

  const download = async () => {
    if (savingPDF.current) return;
    savingPDF.current = true;
    setSaving(true);
    setNote(null);
    try {
      const result = await downloadAcknowledgementReceipt(receipt);
      setNote(result.message ? { ok: result.ok, text: result.message } : null);
    } catch {
      setNote({ ok: false, text: "Couldn’t save the PDF. Try again." });
    } finally {
      savingPDF.current = false;
      setSaving(false);
    }
  };

  return (
    <Screen edges={["left", "right", "bottom"]}>
      <ScrollView className="gg-screen" contentContainerClassName="gg-page gap-6 pb-8 pt-4">
        <View className="gap-2">
          {group ? <Text className="text-overline text-text-muted">{group.toUpperCase()}</Text> : null}
          <Text className="text-h2 text-text-primary" accessibilityRole="header">
            {ACK_RECEIPT_TITLE}
          </Text>
          <Text className="text-body text-text-secondary">
            {NOT_OFFICIAL_RECEIPT} It lists what is on this delivery and {paidWords.listed}.
            {signing.line ? ` ${signing.line}` : ""}
          </Text>
        </View>

        {/* Every row keeps its value whole: at large text the value drops under its label
            instead of clipping an AR number, an order reference or an amount. */}
        <View className="gg-card" testID="ack-receipt-facts">
          <SpecRow label="AR number" value={receipt.arNumber} whole />
          <SpecRow label="Order number" value={orderReference(receipt.orderNumber) ?? receipt.orderNumber} whole />
          <SpecRow label="Date issued" value={issuedStamp(receipt.issuedAt)} whole />
          <SpecRow label="Issued to" value={receipt.issuedTo} whole />
        </View>

        <View className="gap-3">
          <Text className="text-overline text-text-muted">ON THIS DELIVERY</Text>
          <View className="gg-card">
            {receipt.lines.map((line) => (
              <View
                key={line.id}
                className="gap-0.5 border-b border-outline-subtle py-3"
                accessible
                accessibilityLabel={`${line.description}. ${lineDetail(line)}. Subtotal ${formatPhp(line.subtotalMinor)}.`}
              >
                <View className="flex-row flex-wrap items-baseline justify-between gap-x-4">
                  <Text className="shrink text-body font-medium text-text-primary">{line.description}</Text>
                  <Text className="ml-auto max-w-full text-right text-body text-text-primary">{formatPhp(line.subtotalMinor)}</Text>
                </View>
                <Text className="text-caption text-text-muted">{lineDetail(line)}</Text>
              </View>
            ))}
            {receiptAdjustments(receipt).map((row) => (
              <SpecRow key={row.label} label={row.label} value={row.value} whole />
            ))}
            <View className="flex-row flex-wrap items-baseline justify-between gap-x-4 pt-3">
              <Text className="text-body-lg text-text-secondary">Grand total</Text>
              <Text className="text-h3 text-text-primary">{formatPhp(receipt.grandTotalMinor)}</Text>
            </View>
          </View>
        </View>

        {receipt.payments.length ? (
          <View className="gap-3">
            <Text className="text-overline text-text-muted">PAYMENT AS RECORDED</Text>
            <View className="gg-card">
              {receipt.payments.map((payment, index) => (
                <View key={payment.code} className={index > 0 ? "pt-3" : undefined}>
                  {receipt.payments.length > 1 ? (
                    <Text className="pt-1 text-body font-medium text-text-primary">
                      {paymentHeading(index, receipt.payments.length)}
                    </Text>
                  ) : null}
                  {paymentRows(payment).map((row) => (
                    <SpecRow key={row.label} label={row.label} value={row.value} whole />
                  ))}
                </View>
              ))}
              <Text className="pt-3 text-caption text-text-muted">
                {paidWords.closing}
              </Text>
            </View>
          </View>
        ) : null}

        {group ? (
          <Text className="text-caption text-text-secondary">
            Each part of a multi-shop order has its own acknowledgement receipt and number. This one
            covers {order?.groupLabel ? deliveryLabel({ ...order, label: order.groupLabel }) : "this part"} only. Switch parts on the order to see the others.
          </Text>
        ) : null}

        <ReceiptNote text={receipt.note} />
        <Text className="text-center text-caption text-text-secondary">{signing.pdf}</Text>
      </ScrollView>

      <View className="gap-2 border-t border-outline bg-surface px-4 pb-2 pt-3">
        <PrimaryButton
          label={saving ? "Preparing the PDF…" : "Download receipt (PDF)"}
          disabled={saving}
          onPress={() => void download()}
        />
        {note ? (
          <Text
            className={note.ok ? "text-center text-caption text-text-secondary" : "text-center text-caption text-error"}
            accessibilityLiveRegion="polite"
          >
            {note.text}
          </Text>
        ) : null}
      </View>
    </Screen>
  );
}

/** GRIDGO's own words on what this receipt is, exactly as sent. */
function ReceiptNote({ text }: { text: string }) {
  const colors = useThemeColors();
  return (
    <View className="gg-card flex-row gap-3" accessible accessibilityRole="text">
      <Info size={20} color={colors.textSecondary} strokeWidth={2} aria-hidden />
      <Text className="min-w-0 flex-1 text-body text-text-secondary">{text}</Text>
    </View>
  );
}
