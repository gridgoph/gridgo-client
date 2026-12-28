import { useRouter } from "expo-router";
import { Receipt, X } from "lucide-react-native";
import { useCallback, useEffect } from "react";
import { Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useThemeColors } from "@/hooks/useTheme";
import { useServerNow } from "@/hooks/useVoucherClock";
import {
  CHECKOUT_RESUME_LINE,
  CHECKOUT_RESUME_TITLE,
  payLeftLabel,
  receiptResumeLine,
  receiptStillDue,
  RECEIPT_RESUME_TITLE,
} from "@/lib/pickerResume";
import { serverClockKnown } from "@/lib/serverClock";
import { useCart } from "@/store/cart";
import { useExpress } from "@/store/express";
import { expressPlanHref } from "@/lib/planExpress";
import { basketStanding, usePickerResume } from "@/store/pickerResume";

/** `orderId` is null for a basket still in checkout: it is not an order yet. */
export type PickerResumeCardView = { title: string; line: string; orderId: string | null };

/** With nothing to count down, the clock only needs to be roughly current. */
const IDLE_TICK_MS = 60 * 60 * 1000;

/**
 * A payment a closed run was on when Android ended it behind the receipt
 * picker, as Home's notice: a regular checkout whose receipt did not come back,
 * said once its basket is read, or an Express order (gridgo-client#548). Shown only while
 * GRIDGO's own answer for the order still waits on this client's QR payment;
 * read again whenever Home comes into focus or an order changes, and once
 * more on the tap. Null when there is nothing to offer. Only an actual returned selection reopens its step, from focused Home.
 */
export function usePickerResumeCard(focused = true): PickerResumeCardView | null {
  const router = useRouter();
  const recovered = usePickerResume((state) => state.recovered);
  // The Artwork step draws a basket item, so its file waits for the basket.
  const basketRead = useCart((state) => state.cart !== null);
  const owner = usePickerResume((state) => state.owner);
  const offer = usePickerResume((state) => state.offer);
  const order = usePickerResume((state) => state.offerOrder);
  const checkoutOffer = usePickerResume((state) => state.checkoutOffer);
  const basket = useCart(() => (checkoutOffer ? basketStanding(checkoutOffer) : null));
  // Home calls this hook itself: tick each second only while there is a payment to count down,
  // or the whole of Home renders every second for nothing.
  const now = useServerNow(offer && order ? 1000 : IDLE_TICK_MS);
  const clockKnown = serverClockKnown();

  const refresh = useCallback(() => usePickerResume.getState().load(), []);
  useLiveRefresh(["orders"], refresh);
  // A sign-in on Home has no focus change: the account itself starts a read.
  useEffect(() => {
    if (owner) void usePickerResume.getState().load();
  }, [owner]);

  const due = offer && order ? receiptStillDue(order, now, clockKnown) : null;
  const stale = offer !== null && order !== null && due === null;

  // Paid, cancelled, moved, out of time: the record goes with the card.
  useEffect(() => {
    if (stale) void usePickerResume.getState().dismiss();
  }, [stale]);

  useEffect(() => {
    if (!focused || !recovered || (recovered.kind === "artwork" && !basketRead)) return;
    const result = usePickerResume.getState().openRecovered();
    if (!result) return;
    if (result.kind === "express_receipt") {
      router.push({ pathname: "/express/order/[id]", params: { id: result.orderId, receipt: "1" } });
      return;
    }
    if (result.kind === "checkout_receipt") {
      router.push("/checkout");
      return;
    }
    if (result.kind === "artwork") {
      router.push({ pathname: "/request/artwork", params: { lineId: result.lineId } });
      return;
    }
    const { planPreset, planTarget } = result.draft;
    useExpress.getState().reset();
    useExpress.setState(result.draft);
    for (const { asset, idempotencyKey } of result.pending ?? []) useExpress.getState().upload(asset, idempotencyKey);
    for (const asset of result.assets) useExpress.getState().upload({ ...asset, mimeType: asset.mimeType ?? null });
    router.push(planPreset ? expressPlanHref(planPreset, planTarget) : "/express");
  }, [focused, recovered, basketRead, order, router]);

  // A checkout's file waiting for its basket hides nothing: an Express payment's minutes run on.
  if (recovered && recovered.kind !== "checkout_receipt") return null;
  // The Express payment has minutes left, so it goes first.
  if (!offer || !due) {
    return basket === "same" || basket === "changed"
      ? { title: CHECKOUT_RESUME_TITLE, line: CHECKOUT_RESUME_LINE, orderId: null }
      : null;
  }
  return { title: RECEIPT_RESUME_TITLE, line: receiptResumeLine(payLeftLabel(due.payBy, now, clockKnown), offer.closed), orderId: offer.orderId };
}

/** One tap opens the order's QR receipt, or checkout; the record is removed before it does. */
export function PickerResumeCard({ view }: { view: PickerResumeCardView }) {
  const colors = useThemeColors();
  const router = useRouter();

  const open = async () => {
    if (view.orderId === null) {
      if (await usePickerResume.getState().claimCheckout()) router.push("/checkout");
      return;
    }
    const record = await usePickerResume.getState().claim();
    if (record) router.push({ pathname: "/express/order/[id]", params: { id: record.orderId, receipt: "1" } });
  };

  return (
    <View className="gg-card-flush flex-row items-center pl-4" testID="picker-resume-card" accessibilityLiveRegion="polite">
      <Receipt size={24} color={colors.textPrimary} strokeWidth={2} aria-hidden />
      <Pressable
        onPress={() => void open()}
        accessibilityRole="button"
        accessibilityLabel={`${view.title}. ${view.line}`}
        className="gg-touch min-w-0 flex-1 justify-center px-3 py-3"
        style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
      >
        <Text className="text-body-lg font-bold text-text-primary" numberOfLines={2}>
          {view.title}
        </Text>
        <Text className="text-caption text-text-secondary" numberOfLines={3}>
          {view.line}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => void (view.orderId === null ? usePickerResume.getState().dismissCheckout() : usePickerResume.getState().dismiss())}
        accessibilityRole="button"
        accessibilityLabel="Dismiss"
        className="gg-touch items-center justify-center"
        style={({ pressed }) => ({ width: 44, height: 44, opacity: pressed ? 0.6 : 1 })}
      >
        <X size={18} color={colors.textMuted} strokeWidth={2} />
      </Pressable>
    </View>
  );
}
