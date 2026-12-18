import { usePlatformSettings } from "@/store/platformSettings";
import { Stack, useRouter } from "expo-router";
import { Check, MessageSquare, Phone, PersonStanding } from "lucide-react-native";
import { useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { OrderNotices } from "@/components/OrderNotices";
import { BottomPanel, SentStepLine } from "@/components/express/AcceptFirstParts";
import { MapBackdrop, shopOf, type ShopFacts } from "@/components/express/AcceptFirstScreen";
import { Pressable } from "@/components/Pressable";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import {
  comingLine,
  counterPay,
  keepUntil,
  onMyWayErrorLine,
  orderReadyAt,
  pinGroups,
  printLine,
  quickMessagesFor,
  quickMessageText,
  readyByLabel,
  trackerOf,
  type PinStage,
  type TrackerQuickMessage,
} from "@/lib/orderTracker";
import { expressPillCompact } from "@/lib/headerTitle";
import { voucherCashBlocked } from "@/lib/voucherCashBlocked";
import { apiErrorCode } from "@/lib/whoPrints";
import { useExpressRequest } from "@/store/expressRequest";
import { useExpressShops } from "@/store/expressShops";

/** Until in-app calling ships, Call says so instead of doing nothing. */
export const CALL_SOON = "Calls come in a later update. Message the shop for now.";

type Props = {
  order: api.Order;
  stage: Exclude<PinStage, "other">;
  now: number;
  onResult: (result: api.ExpressActionResult) => void;
};

/**
 * An Express pickup that hands over with the "I'm on my way" PIN (report
 * 83C6494A): Order received while the shop prints (2.4), Your print is
 * ready with I'm on my way (2.5), then the PIN (2.6). Each fits one phone
 * screen at the usual text size; the map stays behind the bottom panel, which
 * scrolls when larger text makes it taller than the screen.
 */
export function PickupPinScreen({ order, stage, now, onResult }: Props) {
  const shop = useShopFacts(order);
  const { fontScale } = useWindowDimensions();
  if (stage === "received") return <OrderReceived order={order} shop={shop} now={now} />;
  const express = order.expressOrder as api.ExpressOrder;
  const requestId = express.request?.requestId ?? order.id;
  return (
    <View className="flex-1 bg-canvas">
      <Stack.Screen options={{ title: pinTitle(stage, fontScale) }} />
      {/* Pay is done only once GRIDGO confirmed the money or nothing is due (counterPay.paid). */}
      <SentStepLine current={counterPay(order).paid ? "done" : "pay"} />
      <View className="min-h-4 flex-1">
        <RequestMap order={order} requestId={requestId} />
      </View>
      <BottomPanel>
        <OrderNotices order={order} compact />
        {stage === "ready" ? (
          <ReadyPanel order={order} shop={shop} now={now} onResult={onResult} />
        ) : (
          <OnMyWayPanel order={order} shop={shop} now={now} />
        )}
      </BottomPanel>
    </View>
  );
}

/**
 * The header's title. At large text "Ready for pickup" did not fit beside the
 * back button and the Express mark, so it says "Ready"; the panel below says
 * the rest ("Your print is ready!").
 */
export function pinTitle(stage: "ready" | "on_my_way", fontScale: number): string {
  if (stage === "on_my_way") return "On my way";
  return expressPillCompact(fontScale) ? "Ready" : "Ready for pickup";
}

function RequestMap({ order, requestId }: { order: api.Order; requestId: string }) {
  const context = useExpressRequest((state) => state.requests[requestId] ?? null);
  return <MapBackdrop order={order} context={context} pickupPoint={order.expressOrder?.pickupPoint ?? null} />;
}

/** The shop's name as the client chose it; a home printer by its first name once it accepted. */
export function useShopFacts(order: api.Order): ShopFacts {
  const express = order.expressOrder;
  const requestId = express?.request?.requestId ?? order.id;
  const context = useExpressRequest((state) => state.requests[requestId] ?? null);
  const known = useExpressShops((state) => state.shops);
  const facts = shopOf(order.supplierId ?? express?.currentSupplierId, context, known, order);
  const home = facts.home || Boolean(express?.pickupPoint) || Boolean(express?.homePrinterFirstName);
  if (!home) return facts;
  return { ...facts, home, logoUrl: null, logoCacheKey: null, name: express?.homePrinterFirstName ?? "Home printer" };
}

/** "Ready in ~10 min", or "Ready by" a time once it is further off. */
function readyIn(order: api.Order, now: number): { label: string; value: string | null } {
  const at = orderReadyAt(order);
  const minutes = at ? Math.ceil((Date.parse(at) - now) / 60_000) : Number.NaN;
  if (!at || !Number.isFinite(minutes)) return { label: "Ready in", value: null };
  if (minutes <= 1) return { label: "Ready in", value: "Any minute" };
  if (minutes <= 90) return { label: "Ready in", value: `~${minutes} min` };
  return { label: "Ready by", value: readyByLabel(at, now) };
}

function OrderReceived({ order, shop, now }: { order: api.Order; shop: ShopFacts; now: number }) {
  const insets = useSafeAreaInsets();
  const replaceEnabled = usePlatformSettings((state) => state.settings?.expressFileReplacementEnabled === true);
  const colors = useThemeColors();
  const router = useRouter();
  const pay = counterPay(order);
  const rows = [
    { label: shop.home ? "Printer" : "Shop", value: shop.name === "the shop" ? null : shop.name },
    { label: "Print", value: printLine(order) },
    readyIn(order, now),
    { label: "Pay", value: pay.summary },
  ].filter((row): row is { label: string; value: string } => Boolean(row.value));
  const name = shop.name === "the shop" ? "The shop" : shop.name;
  return (
    <View className="flex-1 bg-canvas">
      <Stack.Screen options={{ title: "Order received" }} />
      <SentStepLine current={pay.paid ? "done" : "pay"} />
      <View className="min-h-0 flex-1 justify-center gap-4 px-4 py-3">
        <View className="items-center gap-3">
          <View
            className="h-28 w-28 items-center justify-center rounded-pill"
            style={{ backgroundColor: `${colors.success}29` }}
            accessible
            accessibilityLabel="Done"
          >
            <View className="h-20 w-20 items-center justify-center rounded-pill bg-success">
              <Check size={40} color={colors.printerMarkInk} strokeWidth={3} aria-hidden />
            </View>
          </View>
          <Text className="text-h1 font-bold text-text-primary" accessibilityRole="header">
            Order received
          </Text>
          <Text className="text-center text-body-lg text-text-secondary">
            {name} {replaceEnabled && order.expressOrder?.status === "accepted" ? "accepted your order." : "accepted your order and is printing it now."}
          </Text>
        </View>
        <OrderNotices order={order} compact />
        <View className="gap-2 rounded-card bg-surface-variant px-4 py-3">
          {rows.map((row) => (
            <View key={row.label} className="flex-row items-center justify-between gap-3">
              <Text className="text-body-lg text-text-secondary">{row.label}</Text>
              <Text className="min-w-0 shrink text-right text-body-lg font-bold text-text-primary" numberOfLines={1}>
                {row.value}
              </Text>
            </View>
          ))}
        </View>
        <View
          className="flex-row items-center gap-3 rounded-card border-2 border-dashed border-outline px-4 py-3"
          accessible
          accessibilityLabel={"Pickup PIN. Shows when you tap I'm on my way. We'll notify you when it's ready. No lining up."}
        >
          <View className="min-w-0 flex-1 gap-0.5">
            <Text className="text-overline font-medium text-text-muted">PICKUP PIN</Text>
            <Text className="text-body-lg font-bold text-text-primary">Shows when you tap &quot;I&apos;m on my way&quot;</Text>
          </View>
          <Text className="min-w-0 flex-1 text-right text-caption text-text-secondary">
            We&apos;ll notify you when it&apos;s ready. No lining up.
          </Text>
        </View>
      </View>
      <View className="gap-1 border-t border-outline-subtle px-4 pt-3" style={{ paddingBottom: Math.max(insets.bottom, 12) }}>
        <Pressable
          onPress={() => router.push({ pathname: "/order/tracker", params: { id: order.id } })}
          accessibilityRole="button"
          className="gg-btn-primary"
        >
          <Text className="text-button text-action-yellow-on">Track order</Text>
        </Pressable>
        <Pressable
          onPress={() => router.dismissTo("/(tabs)/home")}
          accessibilityRole="button"
          className="min-h-11 items-center justify-center"
        >
          <Text className="text-body-lg font-medium text-text-secondary">Back to home</Text>
        </Pressable>
      </View>
    </View>
  );
}

function PayRow({ order }: { order: api.Order }) {
  const pay = counterPay(order);
  return (
    // At large text the amount drops below the label rather than cut it ("Pay at the…" at 1.35).
    <View className="flex-row flex-wrap items-center justify-between gap-x-3 rounded-card bg-surface-variant px-4 py-3">
      <Text className="min-w-0 shrink text-body-lg text-text-secondary">{pay.label}</Text>
      <Text className="ml-auto text-right text-body-lg font-bold text-text-primary">{pay.value}</Text>
    </View>
  );
}

/** Message opens the shop chat; Call says calling is not live yet. */
function ContactRow({ order }: { order: api.Order }) {
  const colors = useThemeColors();
  const router = useRouter();
  const [calling, setCalling] = useState(false);
  return (
    <View className="gap-2">
      <View className="flex-row gap-2">
        <Pressable
          onPress={() => router.push({ pathname: "/order/shop-chat", params: { orderId: order.id } })}
          accessibilityRole="button"
          className="gg-btn-secondary flex-1 flex-row items-center justify-center gap-2"
        >
          <MessageSquare size={18} color={colors.textPrimary} strokeWidth={2} aria-hidden />
          <Text className="text-button text-text-primary">Message</Text>
        </Pressable>
        <Pressable
          onPress={() => setCalling(true)}
          accessibilityRole="button"
          className="gg-btn-secondary flex-1 flex-row items-center justify-center gap-2"
        >
          <Phone size={18} color={colors.textPrimary} strokeWidth={2} aria-hidden />
          <Text className="text-button text-text-primary">Call</Text>
        </Pressable>
      </View>
      {calling ? (
        <Text className="text-caption text-text-secondary" accessibilityLiveRegion="polite">
          {CALL_SOON}
        </Text>
      ) : null}
    </View>
  );
}

/** The report's one-tap messages, sent through the order's shop chat. */
function QuickMessages({ order, stage, now, heading }: { order: api.Order; stage: PinStage; now: number; heading: boolean }) {
  const messages = quickMessagesFor(trackerOf(order), stage);
  const [sending, setSending] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!messages.length) return null;
  const send = async (message: TrackerQuickMessage) => {
    if (sending) return;
    setSending(message.code);
    setError(null);
    try {
      await api.sendShopQuickMessage(order.id, {
        code: message.code,
        ...(message.needsTime ? { time: keepUntil(now).time } : {}),
      });
      setSent(quickMessageText(message, now));
    } catch (failure) {
      setError(onMyWayErrorLine(apiErrorCode(failure)));
    } finally {
      setSending(null);
    }
  };
  return (
    <View className="gap-2">
      {heading ? <Text className="text-overline font-medium text-text-muted">QUICK MESSAGES</Text> : null}
      <View className="flex-row flex-wrap gap-2">
        {messages.map((message) => (
          <QuickChip
            key={message.code}
            text={quickMessageText(message, now)}
            busy={sending === message.code}
            onPress={() => void send(message)}
          />
        ))}
      </View>
      {sent ? (
        <Text className="text-caption text-success" accessibilityLiveRegion="polite">
          Sent: {sent}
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

function QuickChip({ text, busy, onPress }: { text: string; busy: boolean; onPress: () => void }) {
  // "I'm here · Ania na ko": the Bisaya half is set in italics, as on the report's screen.
  const [english, bisaya] = text.split(" · ");
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={`Send: ${text}`}
      accessibilityState={{ busy }}
      className="min-h-11 justify-center rounded-pill border border-outline px-3"
      style={busy ? { opacity: 0.5 } : undefined}
    >
      <Text className="text-body text-text-primary">
        {english}
        {bisaya ? <Text className="italic">{` · ${bisaya}`}</Text> : null}
      </Text>
    </Pressable>
  );
}

function SuccessMark() {
  const colors = useThemeColors();
  return (
    <View className="h-12 w-12 items-center justify-center rounded-pill bg-success">
      <Check size={24} color={colors.printerMarkInk} strokeWidth={3} aria-hidden />
    </View>
  );
}

/** GRIDGO's words for an order that cannot be paid in cash: no tap, PIN or amount beside them. */
function BlockedNotice({ message }: { message: string }) {
  return (
    <View className="gap-1 rounded-card border border-outline px-4 py-3" accessibilityLiveRegion="polite" testID="voucher-cash-blocked">
      <Text className="text-body-lg font-bold text-text-primary">This order cannot be paid in cash</Text>
      <Text className="text-body text-text-secondary">{message}</Text>
    </View>
  );
}

function ReadyPanel({
  order,
  shop,
  now,
  onResult,
}: {
  order: api.Order;
  shop: ShopFacts;
  now: number;
  onResult: (result: api.ExpressActionResult) => void;
}) {
  const blocked = voucherCashBlocked(order);
  if (blocked) return <BlockedNotice message={blocked.message} />;
  return <ReadyActions order={order} shop={shop} now={now} onResult={onResult} />;
}

function ReadyActions({
  order,
  shop,
  now,
  onResult,
}: {
  order: api.Order;
  shop: ShopFacts;
  now: number;
  onResult: (result: api.ExpressActionResult) => void;
}) {
  const colors = useThemeColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const line = [shop.name === "the shop" ? null : shop.name, printLine(order)].filter(Boolean).join(" · ");
  const go = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      onResult(await api.expressOnMyWay(order.id));
    } catch (failure) {
      setError(onMyWayErrorLine(apiErrorCode(failure)));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <View className="flex-row items-center gap-3">
        <SuccessMark />
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary" accessibilityRole="header">
            Your print is ready!
          </Text>
          {line ? (
            <Text className="text-body text-text-secondary" numberOfLines={1}>
              {line}
            </Text>
          ) : null}
        </View>
      </View>
      <PayRow order={order} />
      <Pressable
        onPress={() => void go()}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel="I'm on my way. Padulong na ko"
        accessibilityState={{ disabled: busy, busy }}
        className={busy ? "gg-btn-primary gg-disabled flex-row gap-3" : "gg-btn-primary flex-row gap-3"}
        // Two lines of label: the button grows with them at large text instead of letting them
        // spill over its edges. At the usual size it stays the 44pt it always was.
        style={{ height: "auto", minHeight: 44, paddingVertical: 1 }}
      >
        <PersonStanding size={22} color={colors.actionYellowOn} strokeWidth={2.25} aria-hidden />
        {/* Shrinks beside the icon and wraps, so neither line runs past the button's edges at 2.0. */}
        <View className="min-w-0 shrink items-center">
          <Text className="text-center text-h3 font-bold text-action-yellow-on">{busy ? "Telling the shop…" : "I'm on my way"}</Text>
          <Text className="text-center text-caption text-action-yellow-on">Padulong na ko</Text>
        </View>
      </Pressable>
      {error ? (
        <Text className="text-caption text-error" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <ContactRow order={order} />
      <QuickMessages order={order} stage="ready" now={now} heading />
    </>
  );
}

function OnMyWayPanel({ order, shop, now }: { order: api.Order; shop: ShopFacts; now: number }) {
  // A PIN issued before the order was blocked is not shown, and no reset follows from it.
  const blocked = voucherCashBlocked(order);
  if (blocked) return <BlockedNotice message={blocked.message} />;
  return <OnMyWayDetails order={order} shop={shop} now={now} />;
}

function OnMyWayDetails({ order, shop, now }: { order: api.Order; shop: ShopFacts; now: number }) {
  const colors = useThemeColors();
  const express = order.expressOrder as api.ExpressOrder;
  const groups = pinGroups(express.pickupPin);
  const walk = express.onMyWay?.walkMinutes ?? trackerOf(order)?.pickup?.walkMinutes ?? null;
  const name = shop.name === "the shop" ? "The shop" : shop.name;
  return (
    <>
      <View
        className="flex-row items-center gap-3 rounded-card px-4 py-3"
        style={{ backgroundColor: `${colors.success}29` }}
        accessibilityLiveRegion="polite"
      >
        <Check size={18} color={colors.success} strokeWidth={2.5} aria-hidden />
        <Text className="min-w-0 flex-1 text-body-lg font-bold text-success">
          {comingLine(name, walk, shop.card?.distanceMeters ?? null)}
        </Text>
      </View>
      {groups ? (
        <View className="items-center gap-2">
          <Text className="text-overline font-medium text-text-muted">YOUR PICKUP PIN</Text>
          <View
            className="flex-row gap-4"
            accessible
            accessibilityRole="text"
            accessibilityLabel={`Your pickup PIN: ${[...groups[0], ...groups[1]].join(" ")}`}
          >
            {groups.map((group, index) => (
              <View key={index} className="flex-row gap-1.5">
                {group.map((digit, place) => (
                  <View
                    key={place}
                    className="h-14 w-11 items-center justify-center rounded-field border border-outline bg-surface-variant"
                  >
                    <Text className="text-h1 font-bold text-text-primary">{digit}</Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
          <Text className="text-center text-body text-text-secondary">
            Say or show this at the counter. The shop hands over only with this PIN.
          </Text>
        </View>
      ) : (
        <View className="gap-1 rounded-card border border-outline px-4 py-3" accessibilityLiveRegion="polite">
          <Text className="text-body-lg font-bold text-text-primary">Your PIN is being reset</Text>
          <Text className="text-body text-text-secondary">
            Too many wrong PINs were tried at the counter. GRIDGO is resetting it and will send you the new one here.
          </Text>
        </View>
      )}
      <PayRow order={order} />
      <QuickMessages order={order} stage="on_my_way" now={now} heading={false} />
      <ContactRow order={order} />
    </>
  );
}
