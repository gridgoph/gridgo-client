import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { CircleCheck, ChevronLeft } from "lucide-react-native";

import { ErrorState } from "@/components/ErrorState";
import { MemberPerkRow } from "@/components/MemberParts";
import { OrganizationDiscountRow } from "@/components/OrganizationDiscount";
import { VoucherDiscountRow } from "@/components/VoucherDiscountRow";
import { MEMBER_PERK_LABEL } from "@/lib/memberships";
import { VOUCHER_SHARE_LABEL } from "@/lib/vouchers";
import { PrintSticker } from "@/components/PrintSticker";
import { OrderReference } from "@/components/OrderReference";
import { PrimaryButton } from "@/components/PrimaryButton";
import { PrintedReceipt } from "@/components/PrintedReceipt";
import { Screen } from "@/components/Screen";
import { SecondaryButton } from "@/components/SecondaryButton";
import { ServiceFeeRow } from "@/components/ServiceFeeRow";
import { GroupPlate } from "@/components/ShopGroupSection";
import { groupDateLine } from "@/lib/basketGroups";
import { SkeletonLine, SkeletonList } from "@/components/Skeleton";
import { SpecRow } from "@/components/SpecRow";
import { useReceiptPrintSound } from "@/hooks/useReceiptPrintSound";
import { useScreenShown } from "@/hooks/useScreenShown";
import { useThemeColors } from "@/hooks/useTheme";
import { FILE_CHECK_AFTER_PAYMENT } from "@/lib/checkout";
import * as api from "@/lib/api";
import { formatPhp } from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { physicalInvoiceEntry, physicalInvoiceRequestsEnabled } from "@/lib/physicalInvoice";
import { canRate } from "@/lib/rating";
import {
  HOME_TAB,
  isCheckoutReceipt,
  isPrintedReceipt,
  ORDERS_TAB,
  placedReceiptFor,
  RECEIPT_BLURB,
  RECEIPT_HEADLINE,
  receiptFromInvoice,
  receiptFromOrder,
  receiptFulfilmentRow,
  withBasket,
  type ReceiptView,
} from "@/lib/receipt";
import { formatTimelineStamp } from "@/lib/relativeTime";
import { serviceFeeVisibleToClient } from "@/lib/serviceFee";
import { VOUCHER_CASH_BLOCKED_TITLE } from "@/lib/voucherCashBlocked";
import { usePlatformSettings } from "@/store/platformSettings";

/**
 * The acknowledgement that this order was placed.
 *
 * The invoice snapshot already exists on GRIDGO. This screen is the first
 * place a client can open it: GRIDGO printing, delivery, the total, and the
 * payment reference they sent. The snapshotted fee is already inside printing.
 */
export default function OrderReceiptScreen() {
  const { orderId, from } = useLocalSearchParams<{ orderId: string; from?: string }>();
  const router = useRouter();
  const colors = useThemeColors();
  const fromCheckout = isCheckoutReceipt(from);
  // Checkout and the receipt-ready notice are the receipt being issued: both
  // print it, with its sound. Order detail opens the reference copy, still.
  const printed = isPrintedReceipt(from);
  const shown = useScreenShown();
  const playPrintSound = useReceiptPrintSound();
  const settings = usePlatformSettings((state) => state.settings);
  const loadSettings = usePlatformSettings((state) => state.load);

  // Checkout hands over the summary it was just given, so the slip can print
  // at once; the reads below refresh it.
  const [view, setView] = useState<ReceiptView | null>(() =>
    fromCheckout ? placedReceiptFor(orderId) : null,
  );
  const [order, setOrder] = useState<api.Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<typeof ORDERS_TAB | typeof HOME_TAB | null>(null);
  const loadSequence = useRef(0);

  const exitToOrders = useCallback(() => {
    setLeaving(ORDERS_TAB);
  }, []);

  // After place, history can still be the request. Intercept every back path
  // — header, gesture, Android arrow — so none of them reopen artwork. The
  // flag drops first so this guard cannot also catch the dismiss it starts.
  usePreventRemove(fromCheckout && !leaving, exitToOrders);

  useEffect(() => {
    if (!leaving) return;
    router.dismissTo(leaving);
  }, [leaving, router]);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    if (!orderId) return;
    try {
      const [invoiceResult, current] = await Promise.all([
        api.getInvoice(orderId).catch(() => null),
        api.getOrder(orderId),
        loadSettings({ refresh: true }).catch(() => null),
      ]);
      if (sequence !== loadSequence.current) return;
      // A multi-shop receipt marks any group that stopped since it was paid.
      // A failed basket read costs only that mark, never the receipt.
      const basket = invoiceResult?.groups && current.basketId
        ? await api.getBasket(current.basketId).catch(() => null)
        : null;
      if (sequence !== loadSequence.current) return;
      const built = invoiceResult
        ? receiptFromInvoice(invoiceResult, current)
        : receiptFromOrder(current);
      const next = built && basket ? withBasket(built, basket) : built;
      if (!next) {
        setView(null);
        setOrder(current);
        setError("GRIDGO has not issued a receipt for this order yet.");
        return;
      }
      setView(next);
      setOrder(current);
      setError(null);
    } catch (caught) {
      if (sequence !== loadSequence.current) return;
      setError(userFacingError(caught, "Could not load this receipt. Open the order and try again."));
    }
  }, [orderId, loadSettings]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        loadSequence.current++;
      };
    }, [load]),
  );

  const physicalInvoice = physicalInvoiceEntry(order, physicalInvoiceRequestsEnabled(settings));

  const openOrder = () => {
    if (!orderId) return;
    router.push({ pathname: "/order/[id]", params: { id: orderId } });
  };

  const headerEscape = fromCheckout ? (
    <Stack.Screen
      options={{
        title: "Order placed",
        headerLeft: () => (
          <Pressable
            onPress={exitToOrders}
            accessibilityRole="button"
            accessibilityLabel="Back to orders"
            hitSlop={12}
            className="flex-row items-center gap-1 pr-3"
          >
            <ChevronLeft size={24} color={colors.textPrimary} strokeWidth={2} />
            <Text className="text-body-lg text-text-primary">Orders</Text>
          </Pressable>
        ),
      }}
    />
  ) : null;

  if (error && !view) {
    return (
      <Screen edges={["bottom"]}>
        {headerEscape}
        <View className="gg-page gap-3 pt-6">
          <ErrorState label="Could not load receipt" body={error} onRetry={() => void load()} />
          {orderId ? <SecondaryButton label="View this order" onPress={openOrder} /> : null}
        </View>
      </Screen>
    );
  }

  if (printed) {
    return (
      <Screen edges={["bottom"]}>
        {headerEscape}
        <PrintedReceipt
          view={view}
          showServiceFee={serviceFeeVisibleToClient(settings)}
          shown={shown}
          onPrint={playPrintSound}
          thanks={fromCheckout ? <OrderPlacedThanks /> : null}
          note={fromCheckout ? <OrderPlacedNext /> : null}
          actions={
            fromCheckout ? (
              <>
                <View className="flex-1">
                  <PrimaryButton label="View order" onPress={openOrder} />
                </View>
                <View className="flex-1">
                  <SecondaryButton label="Back to Home" onPress={() => setLeaving(HOME_TAB)} />
                </View>
              </>
            ) : (
              <>
                <View className="flex-1">
                  <PrimaryButton label="View order" onPress={openOrder} />
                </View>
                {orderId && physicalInvoice ? (
                  <View className="flex-1">
                    <SecondaryButton
                      label={physicalInvoice.label}
                      onPress={() =>
                        router.push({ pathname: "/order/physical-invoice", params: { orderId } })
                      }
                    />
                  </View>
                ) : null}
              </>
            )
          }
        />
      </Screen>
    );
  }

  if (!view) {
    return (
      <Screen edges={["bottom"]}>
        {headerEscape}
        <View className="gg-page gap-4 pt-6">
          <SkeletonLine width="w-1/2" height="h-7" />
          <SkeletonLine width="w-3/4" height="h-5" />
          <SkeletonList count={3} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={["bottom"]}>
      {headerEscape}
      <ScrollView overScrollMode="never" className="gg-screen" contentContainerClassName="gg-page gap-5 pb-12 pt-3">
        <View className="gap-3">
          <View className="flex-row items-center gap-3">
            <PrintSticker name="receipt" size={44} />
            <View className="min-w-0 flex-1 gap-1">
              <Text accessibilityRole="header" className="text-h3 text-text-primary">{RECEIPT_HEADLINE}</Text>
              <OrderReference id={view.orderId} wrap />
            </View>
          </View>
          <Text className="text-body text-text-secondary">{RECEIPT_BLURB}</Text>
        </View>

        <View className="gg-card">
          {view.invoiceNumber ? (
            <SpecRow label="Invoice" value={view.invoiceNumber} />
          ) : null}
          {view.issuedAt ? (
            <SpecRow label="Issued" value={formatTimelineStamp(view.issuedAt)} />
          ) : null}
          {view.cashBlockedLine ? (
            <>
              <SpecRow label="Payment" value={VOUCHER_CASH_BLOCKED_TITLE} />
              <Text className="pb-1 text-body text-text-secondary" testID="receipt-cash-blocked">
                {view.cashBlockedLine}
              </Text>
            </>
          ) : view.cashLine ? (
            <SpecRow label="Payment" value={view.cashLine} />
          ) : view.paymentReference ? (
            <SpecRow label="Payment reference" value={view.paymentReference} />
          ) : (
            <SpecRow label="Payment reference" value="Waiting on your QR receipt" />
          )}
        </View>

        {view.groups ? (
          <View className="gap-3">
            <Text className="text-overline text-text-muted">WHAT WAS ORDERED</Text>
            {view.groups.map((group) => (
              <View key={group.orderId} className="gg-card" testID={`receipt-group-${group.letter}`}>
                <View className="flex-row items-center gap-3 pb-2">
                  <GroupPlate letter={group.letter} size="sm" />
                  <View className="min-w-0 flex-1">
                    <Text className="text-body-lg font-medium text-text-primary">{group.label}</Text>
                    <Text className="text-caption text-text-secondary">{groupDateLine(group.deadline)}</Text>
                  </View>
                  <Text className="text-body font-medium text-text-primary">
                    {formatPhp(group.totalMinor)}
                  </Text>
                </View>
                {group.cashLine ? <Text className="pb-2 text-caption text-text-secondary">{group.cashLine}</Text> : null}
                {group.stopped ? (
                  <Text className="pb-2 text-caption text-text-secondary">{group.stopped}</Text>
                ) : null}
                {group.lines.map((line) => (
                  <SpecRow
                    key={line.id}
                    label={line.quantity > 1 ? `${line.name} · ${line.quantity}` : line.name}
                    value={line.amountLabel}
                  />
                ))}
                <SpecRow
                  label="Delivery"
                  value={group.deliveryFeeMinor === 0 ? "None" : formatPhp(group.deliveryFeeMinor)}
                />
                <OrganizationDiscountRow source={group} />
                <MemberPerkRow source={group} label={MEMBER_PERK_LABEL} />
                <VoucherDiscountRow source={group} label={VOUCHER_SHARE_LABEL} />
              </View>
            ))}
          </View>
        ) : view.lines.length ? (
          <View className="gap-3">
            <Text className="text-overline text-text-muted">WHAT WAS ORDERED</Text>
            <View className="gg-card">
              {view.lines.map((line) => (
                <SpecRow
                  key={line.id}
                  label={line.quantity > 1 ? `${line.name} · ${line.quantity}` : line.name}
                  value={line.amountLabel}
                />
              ))}
            </View>
          </View>
        ) : null}

        <View className="gap-3">
          <Text className="text-overline text-text-muted">PAYMENT DETAILS</Text>
          <View className="gg-card">
            <SpecRow label="Printing" value={formatPhp(view.money.printingMinor)} />
            <OrganizationDiscountRow source={view.money} />
            <MemberPerkRow source={view.money} />
            <VoucherDiscountRow source={view.money} />
            <SpecRow {...receiptFulfilmentRow(view.money, view.groups ?? 0)} />
            {serviceFeeVisibleToClient(settings) ? (
              <ServiceFeeRow
                explainOnly
                // Only the receipt's own snapshot: today's settings, or one
                // group's order on a combined receipt, need not be the rule
                // that priced it.
                rateBps={view.money.serviceFeeRateBps}
              />
            ) : null}
            <View className="flex-row flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pt-3">
              <Text className="text-body-lg text-text-secondary">Total</Text>
              <Text className="text-h3 text-text-primary">{formatPhp(view.money.totalMinor)}</Text>
            </View>
          </View>
          {orderId && physicalInvoice ? (
            <SecondaryButton
              label={physicalInvoice.label}
              onPress={() =>
                router.push({
                  pathname: "/order/physical-invoice",
                  params: { orderId },
                })
              }
            />
          ) : null}
        </View>

        {order && canRate(order) ? (
          <View className="gg-card gap-3 p-4">
            <Text className="text-h3 text-text-primary">How did it go?</Text>
            <Text className="text-body text-text-secondary">
              Rate this job and GRIDGO sends your next one to a shop that did well by you.
            </Text>
            <PrimaryButton
              label="Rate this order"
              onPress={() =>
                router.push({ pathname: "/order/rate", params: { orderId: order.id } })
              }
            />
          </View>
        ) : (
          <PrimaryButton label="View this order" onPress={openOrder} />
        )}
      </ScrollView>
    </Screen>
  );
}

/**
 * The calm close to the print, in one line so the slip keeps the screen
 * (B2911823). Placed, not paid — the slip's own payment line says where the
 * payment stands, so the thank-you does not say it again.
 */
function OrderPlacedThanks() {
  const colors = useThemeColors();
  return (
    <View className="flex-row items-center gap-2" accessible accessibilityRole="header">
      <CircleCheck size={22} color={colors.success} strokeWidth={2} aria-hidden />
      <Text className="min-w-0 flex-1 text-body-lg font-medium text-text-primary">
        Thank you for ordering
      </Text>
    </View>
  );
}

/** What happens next, under the slip. The shop hears of the job only once the file passes (#122). */
function OrderPlacedNext() {
  return <Text className="text-body text-text-secondary">{FILE_CHECK_AFTER_PAYMENT}</Text>;
}
