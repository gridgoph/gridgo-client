import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { CircleCheck, ChevronLeft } from "lucide-react-native";

import { ErrorState } from "@/components/ErrorState";
import { PrimaryButton } from "@/components/PrimaryButton";
import { PrintedReceipt } from "@/components/PrintedReceipt";
import { Screen } from "@/components/Screen";
import { SecondaryButton } from "@/components/SecondaryButton";
import { useReceiptPrintSound } from "@/hooks/useReceiptPrintSound";
import { useScreenShown } from "@/hooks/useScreenShown";
import { useThemeColors } from "@/hooks/useTheme";
import { FILE_CHECK_AFTER_PAYMENT } from "@/lib/checkout";
import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { physicalInvoiceEntry, physicalInvoiceRequestsEnabled } from "@/lib/physicalInvoice";
import { canRate } from "@/lib/rating";
import {
  HOME_TAB,
  isCheckoutReceipt,
  isPrintedReceipt,
  ORDERS_TAB,
  placedReceiptFor,
  receiptFromInvoice,
  receiptFromOrder,
  withBasket,
  type ReceiptView,
} from "@/lib/receipt";
import { serviceFeeVisibleToClient } from "@/lib/serviceFee";
import { usePlatformSettings } from "@/store/platformSettings";

/**
 * The acknowledgement that this order was placed.
 *
 * The invoice snapshot already exists on GRIDGO. This screen is the first
 * place a client can open it: GRIDGO printing, delivery, the total, and the
 * payment reference they sent. The snapshotted fee is already inside printing.
 */
export default function OrderReceiptScreen() {
  const { orderId, from } = useLocalSearchParams<{ orderId?: string; from?: string }>();
  const router = useRouter();
  if (!orderId) {
    return (
      <Screen edges={["bottom"]}>
        <ScrollView contentContainerClassName="gg-page pb-8 pt-6">
          <ErrorState
            label="Incomplete receipt link"
            body="Open the order to see its receipt."
            retryLabel="Go to Orders"
            onRetry={() => router.dismissTo(ORDERS_TAB)}
          />
        </ScrollView>
      </Screen>
    );
  }
  return <Receipt key={orderId} orderId={orderId} from={from} />;
}

function Receipt({ orderId, from }: { orderId: string; from?: string }) {
  const router = useRouter();
  const colors = useThemeColors();
  const fromCheckout = isCheckoutReceipt(from);
  // Checkout and the receipt-ready notice are the receipt being issued: both
  // play the sound. Reopening from an order uses the same animation silently.
  const issued = isPrintedReceipt(from);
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
    // Keep the existing order, selected tab and scroll position when this
    // slip was opened from that order. Issued receipts have a separate back path.
    if (from === "order" && router.canGoBack()) {
      router.back();
      return;
    }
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
        <ScrollView contentContainerClassName="gg-page gap-3 pb-8 pt-6">
          <ErrorState label="Could not load receipt" body={error} onRetry={() => void load()} />
          <SecondaryButton label="View this order" onPress={openOrder} />
        </ScrollView>
      </Screen>
    );
  }

  const rateOrder = !issued && order && canRate(order) ? order : null;
  return (
    <Screen edges={["bottom"]}>
      {headerEscape}
      <PrintedReceipt
        referenceCopy={!issued}
        view={view}
        showServiceFee={serviceFeeVisibleToClient(settings)}
        shown={shown}
        onPrint={issued ? playPrintSound : undefined}
        thanks={fromCheckout ? <OrderPlacedThanks /> : null}
        note={fromCheckout ? <OrderPlacedNext /> : null}
        actions={
          <>
            <View className="min-w-[128px] flex-1">
              {rateOrder ? (
                <PrimaryButton
                  label="Rate this order"
                  onPress={() => router.push({ pathname: "/order/rate", params: { orderId: rateOrder.id } })}
                />
              ) : (
                <PrimaryButton label={issued ? "View order" : from === "order" ? "Back to order" : "View this order"} onPress={openOrder} />
              )}
            </View>
            {fromCheckout ? (
              <View className="min-w-[128px] flex-1">
                <SecondaryButton label="Back to Home" onPress={() => setLeaving(HOME_TAB)} />
              </View>
            ) : physicalInvoice ? (
              <View className="min-w-[128px] flex-1">
                <SecondaryButton
                  label={physicalInvoice.label}
                  onPress={() => router.push({ pathname: "/order/physical-invoice", params: { orderId } })}
                />
              </View>
            ) : null}
          </>
        }
      />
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
