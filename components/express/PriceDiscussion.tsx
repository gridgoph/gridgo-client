import { useRouter } from "expo-router";
import { Map as MapIcon, Navigation } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Modal, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { replacementOutcome } from "@/lib/expressReplacement";
import { useScreenFocused } from "@/hooks/useScreenFocused";
import { CountdownPill } from "@/components/express/AcceptFirstParts";
import { Pressable } from "@/components/Pressable";
import { ServiceFeeRow } from "@/components/ServiceFeeRow";
import { SkeletonBlock } from "@/components/Skeleton";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { ApiError } from "@/lib/api";
import { askNoDealReason, isAskPriceOrder } from "@/lib/askPrice";
import {
  canAnswer,
  discussionBarLine,
  loweredCard,
  noDealSheet,
  offerCard,
  offerOutcomeLine,
  priceDiscussionOf,
  priceErrorLine,
  samePriceOffered,
} from "@/lib/priceDiscussion";
import { apiErrorCode } from "@/lib/whoPrints";
import { useExpress } from "@/store/express";

/** GRIDGO's own words on a refusal, when it sent some (an unpayable total names its limit). */
function errorMessage(error: unknown): string | null {
  const body = error instanceof ApiError ? (error.body as { message?: unknown } | null) : null;
  return body && typeof body.message === "string" ? body.message : null;
}

/**
 * The yellow bar under the chat header while the price is discussed (report
 * 14BC3220, P1-R4): "Discussing price", what happens next, and the five
 * minutes on the ring pill.
 */
export function PriceDiscussionBar({
  discussion,
  product,
  now,
  onExpire,
}: {
  discussion: api.ExpressPriceDiscussion;
  product: api.ExpressProductUnit | null;
  now: number;
  onExpire: () => void;
}) {
  const line = discussionBarLine(discussion, product);
  // P1-R4: a 57 px strip at 390, two 14/18 lines beside the pill.
  return (
    <View
      className="flex-row items-center gap-3 border-b border-action-yellow bg-action-yellow-soft px-4 py-2.5"
      testID="price-discussion-bar"
    >
      <Text className="min-w-0 flex-1 text-text-primary" style={{ fontSize: 14, lineHeight: 18 }} accessibilityLiveRegion="polite">
        <Text className="font-bold">Discussing price</Text>
        {` · ${line}`}
      </Text>
      {discussion.deadlineAt ? (
        <CountdownPill
          until={discussion.deadlineAt}
          now={now}
          purpose="left to agree a price"
          onExpire={onExpire}
          testID="price-discussion-clock"
        />
      ) : null}
    </View>
  );
}

/**
 * The shop's price card in the chat (P1-R4). Only the discussion's current
 * card, still open, carries Disagree and Agree, and only once a fresh read
 * of the order since this screen was opened confirms it; until then the
 * buttons wait as shapes, and a failed read offers a retry.
 */
export function PriceOfferCard({
  order,
  offer,
  discussion,
  shop,
  product,
  showFee,
  fresh,
  readFailed,
  onRetryRead,
  onResult,
  replacedBy = null,
}: {
  order: api.Order;
  offer: api.ExpressPriceOffer;
  /** The newest discussion read; decides whether this card can still be answered. */
  discussion: api.ExpressPriceDiscussion | null;
  shop: string;
  product: api.ExpressProductUnit | null;
  showFee: boolean;
  fresh: boolean;
  readFailed: boolean;
  onRetryRead: () => void;
  onResult: (result: api.ExpressActionResult) => void;
  /** The shop's lower price that replaced this card (gridgo-api#570): its total is no longer the price. */
  replacedBy?: api.ExpressPriceChange | null;
}) {
  const [busy, setBusy] = useState<"agree" | "disagree" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const card = offerCard(offer, { shop, product, showFee });
  // A lower price closes the card: never a decision, and its total is the one it replaced.
  const open = !replacedBy && canAnswer(discussion, offer.id);
  const outcome = replacedBy
    ? `The shop lowered the price to ${api.formatPhp(replacedBy.newTotalMinor)}. No need to agree.`
    : open
      ? null
      : offerOutcomeLine(discussion?.offer?.id === offer.id ? discussion?.status : "discussing");

  const answer = async (decision: "agree" | "disagree") => {
    if (busy) return;
    setBusy(decision);
    setError(null);
    try {
      onResult(await api.respondExpressPriceOffer(order.id, { offerId: offer.id, decision }));
    } catch (failure) {
      setError(priceErrorLine(apiErrorCode(failure), errorMessage(failure)));
      onRetryRead();
    } finally {
      setBusy(null);
    }
  };

  // P1-R4 at 390 px: 16 px radius, 2 px yellow edge on the paler wash, 14/14 padding, 48 px decisions.
  return (
    <View className="rounded-card border-2 border-action-yellow bg-action-yellow-wash px-3.5 pb-3.5 pt-3.5" testID="price-offer-card">
      <Text className="text-overline font-bold text-text-primary" accessibilityLabel={card.heading}>
        {card.eyebrow}
      </Text>
      {card.reason || card.note ? (
        <Text className="mt-2 text-text-primary" style={{ fontSize: 13, lineHeight: 18 }}>
          {card.reason ? <Text className="font-bold">{`${card.reason}.`}</Text> : null}
          {card.note ? `${card.reason ? " " : ""}"${card.note}"` : null}
        </Text>
      ) : null}
      <View className="mt-2">
        {card.printing ? <PriceRow row={card.printing} large /> : null}
        {card.perUnit ? (
          <Text className="mt-0.5 text-text-muted" style={{ fontSize: 13, lineHeight: 18 }}>
            {card.perUnit}
          </Text>
        ) : null}
        {card.fee ? (
          <ServiceFeeRow
            label={card.fee.label}
            valueText={card.fee.now}
            wasText={card.fee.was}
            rateBps={null}
            divider={false}
            compact
            showInfoIcon
          />
        ) : null}
        {card.extras ? <PriceRow row={card.extras} /> : null}
        {card.delivery ? <PriceRow row={card.delivery} /> : null}
        {card.discount ? <PriceRow row={card.discount} /> : null}
      </View>
      <View className="mt-1 flex-row items-baseline justify-between gap-3 border-t border-action-yellow-rule pt-1">
        <Text className="font-bold text-text-primary" style={{ fontSize: 18, lineHeight: 24 }}>
          {card.totalLabel}
        </Text>
        <Text
          className={replacedBy ? "text-text-muted" : "font-bold text-text-primary"}
          style={[{ fontSize: 18, lineHeight: 24 }, replacedBy ? { textDecorationLine: "line-through" } : null]}
          accessibilityLabel={replacedBy ? `was ${card.total}` : undefined}
          testID="price-offer-total"
        >
          {card.total}
        </Text>
      </View>
      {open && fresh ? (
        <View className="mt-2 flex-row gap-2">
          <Pressable
            onPress={() => void answer("disagree")}
            disabled={busy != null}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy != null, busy: busy === "disagree" }}
            className="h-12 flex-1 items-center justify-center rounded-md border border-outline bg-surface"
          >
            <Text className="text-body-lg font-bold text-text-primary">{busy === "disagree" ? "Sending…" : "Disagree"}</Text>
          </Pressable>
          <Pressable
            onPress={() => void answer("agree")}
            disabled={busy != null}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy != null, busy: busy === "agree" }}
            className="h-12 flex-1 items-center justify-center rounded-md bg-accent px-2"
            style={busy != null ? { opacity: 0.6 } : undefined}
          >
            <Text className="text-body-lg font-bold text-accent-on" numberOfLines={1}>
              {busy === "agree" ? "Agreeing…" : card.agreeLabel}
            </Text>
          </Pressable>
        </View>
      ) : open && readFailed ? (
        <View className="mt-2 gap-2">
          <Text className="text-caption text-error" accessibilityRole="alert">
            Could not check this price is still open.
          </Text>
          <Pressable onPress={onRetryRead} accessibilityRole="button" className="h-12 items-center justify-center rounded-md border border-outline bg-surface">
            <Text className="text-body-lg font-bold text-text-primary">Try again</Text>
          </Pressable>
        </View>
      ) : open ? (
        <View className="mt-2 flex-row gap-2" accessibilityRole="progressbar" accessibilityLabel="Checking this price is still open">
          <SkeletonBlock className="h-12 flex-1 rounded-md" />
          <SkeletonBlock className="h-12 flex-1 rounded-md" />
        </View>
      ) : outcome ? (
        <Text className="mt-2 text-body text-text-secondary" testID="price-offer-outcome">
          {outcome}
        </Text>
      ) : null}
      {error ? (
        <Text className="mt-2 text-caption text-error" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The shop's lower price in the chat (gridgo-api#570): the price card's look,
 * "Shop lowered the price" and the new total, and no Agree or Disagree —
 * a lower price applies at once.
 */
export function PriceLoweredCard({
  change,
  showFee,
  deliveryMinor = 0,
}: {
  change: api.ExpressPriceChange;
  showFee: boolean;
  /** The order's delivery fare: zero on pick up, null when unknown. */
  deliveryMinor?: number | null;
}) {
  const card = loweredCard(change, showFee, deliveryMinor);
  return (
    <View className="rounded-card border-2 border-action-yellow bg-action-yellow-wash px-3.5 pb-3.5 pt-3.5" testID="price-lowered-card">
      <Text className="text-overline font-bold text-text-primary" accessibilityLabel={card.heading}>
        {card.heading.toUpperCase()}
      </Text>
      {card.printing || card.fee ? (
        <View className="mt-2">
          {card.printing ? <PriceRow row={card.printing} large /> : null}
          {card.fee ? (
            <ServiceFeeRow
              label={card.fee.label}
              valueText={card.fee.now}
              wasText={card.fee.was}
              rateBps={null}
              divider={false}
              compact
              showInfoIcon
            />
          ) : null}
          {card.extras ? <PriceRow row={card.extras} /> : null}
          {card.delivery ? <PriceRow row={card.delivery} /> : null}
          {card.discount ? <PriceRow row={card.discount} /> : null}
        </View>
      ) : null}
      <View className="mt-1 flex-row items-baseline justify-between gap-3 border-t border-action-yellow-rule pt-1">
        <Text className="font-bold text-text-primary" style={{ fontSize: 18, lineHeight: 24 }}>
          {card.total.label}
        </Text>
        <View className="flex-row items-baseline gap-1.5">
          {card.total.was ? (
            <Text className="text-text-muted" style={{ fontSize: 15, lineHeight: 20, textDecorationLine: "line-through" }} accessibilityLabel={`was ${card.total.was}`}>
              {card.total.was}
            </Text>
          ) : null}
          <Text className="font-bold text-text-primary" style={{ fontSize: 18, lineHeight: 24 }} testID="price-lowered-total">
            {card.total.now}
          </Text>
        </View>
      </View>
      <Text className="mt-2 text-body text-text-secondary">{card.note}</Text>
    </View>
  );
}

function PriceRow({ row, large = false }: { row: { label: string; was: string | null; now: string }; large?: boolean }) {
  // Printing 16/22, the fee and extras 15/20 (P1-R4).
  const type = large ? { fontSize: 16, lineHeight: 22 } : { fontSize: 15, lineHeight: 20 };
  return (
    <View className="flex-row items-baseline justify-between gap-3">
      <Text className="min-w-0 shrink text-text-primary" style={type}>
        {row.label}
      </Text>
      <View className="flex-row items-baseline gap-1.5">
        {row.was ? (
          <Text className="text-text-muted" style={[type, { textDecorationLine: "line-through" }]} accessibilityLabel={`was ${row.was}`}>
            {row.was}
          </Text>
        ) : null}
        <Text className={large ? "font-bold text-text-primary" : "text-text-primary"} style={type}>
          {row.now}
        </Text>
      </View>
    </View>
  );
}

/**
 * "No problem. Where should it go?" (P1-R5): after Disagree, or five minutes
 * without Agree. The nearest shop at the client's price, or the map with this
 * shop hidden. Nothing is charged; a minute without a choice and GRIDGO sends
 * it to the nearest shop itself. The choices wait for a fresh read of the
 * order, like the card's buttons.
 */
export function NoDealSheet({
  order,
  shop,
  fresh,
  readFailed,
  onRetryRead,
  onResult,
  onClose,
}: {
  order: api.Order;
  shop: string;
  fresh: boolean;
  readFailed: boolean;
  onRetryRead: () => void;
  onResult: (result: api.ExpressActionResult) => void;
  /** Android Back: leave the screen; the sheet returns wherever the order is opened. */
  onClose: () => void;
}) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState<"same_price" | "find_shop" | "cancel" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  // A Modal draws over every screen: only the focused one (chat, or the waiting screen under it) shows the sheet.
  const focused = useScreenFocused();
  const express = order.expressOrder;
  // After an Ask price there was never a price: the sheet says why none came (gridgo-api#530).
  const askReason = isAskPriceOrder(order) ? askNoDealReason(shop, priceDiscussionOf(order)) : null;
  const words = noDealSheet({ shop, totalMinor: express?.money?.totalMinor ?? null, askReason });
  const nearest = samePriceOffered(express);
  const replacement = replacementOutcome(order);
  const refunded = express?.fileReplacement?.refund?.status === "paid";

  const run = async (key: "same_price" | "find_shop" | "cancel") => {
    if (busy) return;
    setBusy(key);
    setError(null);
    try {
      onResult(key === "cancel" ? await api.cancelExpressRequest(order.id) : await api.rerouteExpress(order.id, { action: key }));
    } catch (failure) {
      setError(priceErrorLine(apiErrorCode(failure), errorMessage(failure)));
      onRetryRead();
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal visible={focused} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {/* P1-R5 at 390 px: the sheet starts at y 420 over the grey scrim; 24 px top radius, 20 px sides. */}
      <View className="flex-1 justify-end bg-sheet-scrim">
        <View
          className="bg-surface px-5 pt-3"
          style={{ borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: Math.max(insets.bottom, 12) + 16 }}
          accessibilityViewIsModal
          testID="no-deal-sheet"
        >
          <View className="items-center">
            <View className="h-1 w-10 rounded-pill bg-outline" />
          </View>
          <View className="mt-3.5 gap-1">
            {/* H3 20/26: P1-R5's title sits on one line at 390 px. */}
            <Text className="text-h3 font-bold text-text-primary" accessibilityRole="header">
              {words.title}
            </Text>
            <Text className="text-text-secondary" style={{ fontSize: 15, lineHeight: 21 }}>
              {replacement ? `${replacement} ${refunded ? "The refund is complete." : "Choose where to send your file."}` : words.line}
            </Text>
          </View>
          {asking ? (
            <View className="mt-4 gap-3">
              <Text className="text-body-lg text-text-primary">{refunded ? "Close the search for another printer?" : "Cancel this request? Nothing is charged."}</Text>
              <Pressable
                onPress={() => void run("cancel")}
                disabled={busy != null}
                accessibilityRole="button"
                className="gg-btn items-center justify-center bg-error"
              >
                <Text className="text-button text-surface">{busy === "cancel" ? "Cancelling…" : "Cancel request"}</Text>
              </Pressable>
              <Pressable onPress={() => setAsking(false)} accessibilityRole="button" className="gg-btn-secondary">
                <Text className="text-button text-text-primary">Keep my order</Text>
              </Pressable>
            </View>
          ) : !fresh ? (
            readFailed ? (
              <View className="mt-4 gap-2">
                <Text className="text-body text-error" accessibilityRole="alert">
                  Could not load your order. Check your connection.
                </Text>
                <Pressable onPress={onRetryRead} accessibilityRole="button" className="gg-btn-secondary">
                  <Text className="text-button text-text-primary">Try again</Text>
                </Pressable>
              </View>
            ) : (
              <View className="mt-4 gap-3.5" accessibilityRole="progressbar" accessibilityLabel="Checking your order">
                <SkeletonBlock className="h-24 rounded-card" />
                <SkeletonBlock className="h-28 rounded-card" />
              </View>
            )
          ) : (
            <View className="mt-4 gap-3.5">
              {nearest ? (
                <Choice
                  strong
                  icon={<Navigation size={22} color={colors.actionYellowOn} strokeWidth={2} aria-hidden />}
                  title={words.nearest.title}
                  line={words.nearest.line}
                  busy={busy === "same_price"}
                  disabled={busy != null}
                  onPress={() => void run("same_price")}
                />
              ) : null}
              <Choice
                strong={!nearest}
                icon={<MapIcon size={22} color={nearest ? colors.textPrimary : colors.actionYellowOn} strokeWidth={2} aria-hidden />}
                title={words.map.title}
                line={words.map.line}
                busy={busy === "find_shop"}
                disabled={busy != null}
                onPress={() => void run("find_shop")}
              />
            </View>
          )}
          {error ? (
            <Text className="mt-3 text-caption text-error" accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          {!asking ? (
            <Pressable
              onPress={() => setAsking(true)}
              disabled={busy != null}
              accessibilityRole="button"
              className="mt-4 min-h-11 items-center justify-center"
            >
              <Text className="text-body-lg font-bold text-text-primary underline">Cancel request</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function Choice({
  strong,
  icon,
  title,
  line,
  busy,
  disabled,
  onPress,
}: {
  strong: boolean;
  icon: ReactNode;
  title: string;
  line: string;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${line}`}
      accessibilityState={{ disabled, busy }}
      // P1-R5: 2 px ink edge on the strong choice, 44 px icon disc, 16/22 title over 14/18 lines.
      className={
        strong
          ? "flex-row items-center gap-3.5 rounded-card border-2 border-accent bg-surface px-4 py-4"
          : "flex-row items-center gap-3.5 rounded-card border border-outline bg-surface px-4 py-4"
      }
      style={disabled && !busy ? { opacity: 0.6 } : undefined}
    >
      <View className={strong ? "h-11 w-11 items-center justify-center rounded-pill bg-action-yellow" : "h-11 w-11 items-center justify-center rounded-pill bg-surface-variant"}>
        {icon}
      </View>
      <View className="min-w-0 flex-1">
        <Text className="font-bold text-text-primary" style={{ fontSize: 16, lineHeight: 22 }}>
          {busy ? "Sending…" : title}
        </Text>
        <Text className="text-text-secondary" style={{ fontSize: 14, lineHeight: 18 }}>
          {line}
        </Text>
      </View>
    </Pressable>
  );
}

/** Orders whose map was opened for them on this phone: once each, never again on a revisit. */
const mapsOpened = new Set<string>();

/**
 * No deal on a Plans or A3 order, or "Find a shop myself": the request's map,
 * with every shop already asked hidden (14BC3220). Opened once by itself;
 * `open` reopens it from a button.
 */
export function useNoDealMap(order: api.Order | null, active: boolean, place: Parameters<ReturnType<typeof useExpress.getState>["startRequestPick"]>[1]) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = async () => {
    if (!order || busy) return;
    setBusy(true);
    setError(null);
    const failure = await useExpress.getState().startRequestPick(order, place);
    setBusy(false);
    if (failure) {
      setError(failure);
      return;
    }
    router.push("/express");
  };
  const orderId = order?.id ?? null;
  const latest = useRef(open);
  useEffect(() => {
    latest.current = open;
  });
  useEffect(() => {
    if (!active || !orderId || mapsOpened.has(orderId)) return;
    mapsOpened.add(orderId);
    let fired = false;
    const timer = setTimeout(() => {
      fired = true;
      void latest.current();
    }, 0);
    return () => {
      clearTimeout(timer);
      // Unmounted before it opened: let the next mount open it.
      if (!fired) mapsOpened.delete(orderId);
    };
  }, [active, orderId]);
  return { open, busy, error };
}

/** For tests only. */
export function resetNoDealMaps(): void {
  mapsOpened.clear();
}
