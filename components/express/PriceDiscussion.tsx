import { useRouter } from "expo-router";
import { Map as MapIcon, Navigation } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Modal, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useScreenFocused } from "@/hooks/useScreenFocused";
import { CountdownPill } from "@/components/express/AcceptFirstParts";
import { Pressable } from "@/components/Pressable";
import { SkeletonBlock } from "@/components/Skeleton";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { ApiError } from "@/lib/api";
import {
  DISCUSSION_SECONDS,
  canAnswer,
  discussionBarLine,
  noDealSheet,
  offerCard,
  offerOutcomeLine,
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
  return (
    <View
      className="flex-row items-center gap-3 border-b border-action-yellow bg-action-yellow-soft px-4 py-3"
      testID="price-discussion-bar"
    >
      <Text className="min-w-0 flex-1 text-body text-text-primary" accessibilityLiveRegion="polite">
        <Text className="font-bold">Discussing price</Text>
        {` · ${line}`}
      </Text>
      {discussion.deadlineAt ? (
        <CountdownPill
          until={discussion.deadlineAt}
          windowSeconds={DISCUSSION_SECONDS}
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
}) {
  const [busy, setBusy] = useState<"agree" | "disagree" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const card = offerCard(offer, { shop, product, showFee });
  const open = canAnswer(discussion, offer.id);
  const outcome = open ? null : offerOutcomeLine(discussion?.offer?.id === offer.id ? discussion?.status : "discussing");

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

  return (
    <View className="gap-2 rounded-card border-2 border-action-yellow bg-action-yellow-soft p-4" testID="price-offer-card">
      <Text className="text-overline font-bold text-text-primary" accessibilityLabel={`New price from ${shop}`}>
        {card.eyebrow}
      </Text>
      {card.reason || card.note ? (
        <Text className="text-body text-text-primary">
          {card.reason ? <Text className="font-bold">{`${card.reason}.`}</Text> : null}
          {card.note ? `${card.reason ? " " : ""}"${card.note}"` : null}
        </Text>
      ) : null}
      <View className="gap-1">
        <PriceRow row={card.printing} large />
        {card.perUnit ? <Text className="text-caption text-text-muted">{card.perUnit}</Text> : null}
        {card.fee ? <PriceRow row={card.fee} /> : null}
        {card.extras ? <PriceRow row={card.extras} /> : null}
        {card.delivery ? <PriceRow row={card.delivery} /> : null}
      </View>
      <View className="flex-row items-baseline justify-between gap-3 border-t border-action-yellow pt-2">
        <Text className="text-h3 font-bold text-text-primary">New total</Text>
        <Text className="text-h3 font-bold text-text-primary" testID="price-offer-total">
          {card.total}
        </Text>
      </View>
      {open && fresh ? (
        <View className="mt-1 flex-row gap-3">
          <Pressable
            onPress={() => void answer("disagree")}
            disabled={busy != null}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy != null, busy: busy === "disagree" }}
            className="gg-btn-secondary flex-1 bg-surface"
          >
            <Text className="text-button text-text-primary">{busy === "disagree" ? "Sending…" : "Disagree"}</Text>
          </Pressable>
          <Pressable
            onPress={() => void answer("agree")}
            disabled={busy != null}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy != null, busy: busy === "agree" }}
            className="gg-btn flex-1 items-center justify-center bg-accent"
            style={busy != null ? { opacity: 0.6 } : undefined}
          >
            <Text className="text-button text-accent-on" numberOfLines={1}>
              {busy === "agree" ? "Agreeing…" : card.agreeLabel}
            </Text>
          </Pressable>
        </View>
      ) : open && readFailed ? (
        <View className="mt-1 gap-2">
          <Text className="text-caption text-error" accessibilityRole="alert">
            Could not check this price is still open.
          </Text>
          <Pressable onPress={onRetryRead} accessibilityRole="button" className="gg-btn-secondary bg-surface">
            <Text className="text-button text-text-primary">Try again</Text>
          </Pressable>
        </View>
      ) : open ? (
        <View className="mt-1 flex-row gap-3" accessibilityRole="progressbar" accessibilityLabel="Checking this price is still open">
          <SkeletonBlock className="h-12 flex-1 rounded-pill" />
          <SkeletonBlock className="h-12 flex-1 rounded-pill" />
        </View>
      ) : outcome ? (
        <Text className="text-body text-text-secondary" testID="price-offer-outcome">
          {outcome}
        </Text>
      ) : null}
      {error ? (
        <Text className="text-caption text-error" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function PriceRow({ row, large = false }: { row: { label: string; was: string | null; now: string }; large?: boolean }) {
  return (
    <View className="flex-row items-baseline justify-between gap-3">
      <Text className={large ? "min-w-0 shrink text-body-lg text-text-primary" : "min-w-0 shrink text-body text-text-primary"}>
        {row.label}
      </Text>
      <View className="flex-row items-baseline gap-1.5">
        {row.was ? (
          <Text
            className={large ? "text-body-lg text-text-muted" : "text-body text-text-muted"}
            style={{ textDecorationLine: "line-through" }}
            accessibilityLabel={`was ${row.was}`}
          >
            {row.was}
          </Text>
        ) : null}
        <Text className={large ? "text-body-lg font-bold text-text-primary" : "text-body text-text-primary"}>{row.now}</Text>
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
  const words = noDealSheet({ shop, totalMinor: express?.money?.totalMinor ?? null });
  const nearest = samePriceOffered(express);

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
      <View className="flex-1 justify-end bg-scrim">
        <View
          className="gap-4 bg-surface px-5 pt-3"
          style={{ borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingBottom: Math.max(insets.bottom, 16) + 8 }}
          accessibilityViewIsModal
          testID="no-deal-sheet"
        >
          <View className="items-center">
            <View className="h-1 w-10 rounded-pill bg-outline" />
          </View>
          <View className="gap-1">
            {/* 22/28: the report's title sits on one line at 390 px; h2 wraps its last word. */}
            <Text className="font-bold text-text-primary" style={{ fontSize: 22, lineHeight: 28 }} accessibilityRole="header">
              {words.title}
            </Text>
            <Text className="text-body-lg text-text-secondary">{words.line}</Text>
          </View>
          {asking ? (
            <View className="gap-3">
              <Text className="text-body-lg text-text-primary">Cancel this request? Nothing is charged.</Text>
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
              <View className="gap-2">
                <Text className="text-body text-error" accessibilityRole="alert">
                  Could not load your order. Check your connection.
                </Text>
                <Pressable onPress={onRetryRead} accessibilityRole="button" className="gg-btn-secondary">
                  <Text className="text-button text-text-primary">Try again</Text>
                </Pressable>
              </View>
            ) : (
              <View className="gap-3" accessibilityRole="progressbar" accessibilityLabel="Checking your order">
                <SkeletonBlock className="h-24 rounded-card" />
                <SkeletonBlock className="h-24 rounded-card" />
              </View>
            )
          ) : (
            <View className="gap-3">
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
            <Text className="text-caption text-error" accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          {!asking ? (
            <Pressable
              onPress={() => setAsking(true)}
              disabled={busy != null}
              accessibilityRole="button"
              className="min-h-11 items-center justify-center"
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
      className={
        strong
          ? "flex-row items-center gap-4 rounded-card border-2 border-accent bg-surface px-4 py-4"
          : "flex-row items-center gap-4 rounded-card border border-outline bg-surface px-4 py-4"
      }
      style={disabled && !busy ? { opacity: 0.6 } : undefined}
    >
      <View className={strong ? "h-12 w-12 items-center justify-center rounded-pill bg-action-yellow" : "h-12 w-12 items-center justify-center rounded-pill bg-surface-variant"}>
        {icon}
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-body-lg font-bold text-text-primary">{busy ? "Sending…" : title}</Text>
        <Text className="text-body text-text-secondary">{line}</Text>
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
