import { OrdersBackButton } from "@/components/OrdersBackButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { PrimaryButton } from "@/components/PrimaryButton";
import { OrderSummary } from "@/components/oneOrder/OrderSummary";
import { useOrderRequest } from "@/store/oneOrders";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, Text, View } from "react-native";

import { useScreenFocused } from "@/hooks/useScreenFocused";
import { IssueWindowCard } from "@/components/IssueWindowCard";
import { OrderNotices } from "@/components/OrderNotices";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DesignLinkRow } from "@/components/DesignLinkRow";
import { ErrorState } from "@/components/ErrorState";
import { ReplacementCard } from "@/components/express/ReplacementCard";
import { ExpressShopRecovery, expressShopRecoveryHeld } from "@/components/express/ExpressShopRecovery";
import { SentStepLine } from "@/components/express/AcceptFirstParts";
import { usePlatformSettings } from "@/store/platformSettings";
import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import { PickupPinScreen, useShopFacts } from "@/components/express/PickupPinScreens";
import { VoucherCashBlockedScreen } from "@/components/express/VoucherCashBlocked";
import { RatingForm } from "@/components/express/ShopRating";
import { FormScreen } from "@/components/FormScreen";
import {
  ExpressHero,
  ExpressRail,
  FriendPassCard,
  HomePrinterCard,
  PickupCodeCard,
  ShopCard,
} from "@/components/express/ExpressOrderCards";
import { GuideTarget } from "@/components/GuideTarget";
import { PrintSticker } from "@/components/PrintSticker";
import { GroupRail } from "@/components/express/GroupCards";
import { trackingIndex } from "@/lib/expressGroup";
import { PaymentPanel } from "@/components/PaymentPanel";
import { Screen } from "@/components/Screen";
import { SkeletonLine, SkeletonPill } from "@/components/Skeleton";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useServerNow } from "@/hooks/useVoucherClock";
import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { CLOSE_AS_FINE_BODY, CLOSE_AS_FINE_FAILED } from "@/lib/issueWindow";
import { GUIDE_SAMPLE_ORDER_ID, SAMPLE_PICKUP_CODE, SAMPLE_SHOP } from "@/lib/expressGuide";
import { acceptFirstStage, isAcceptFirst, pickupPointTitle } from "@/lib/acceptFirst";
import { acceptCountdown, expressView } from "@/lib/expressOrder";
import { expressOrderLinks } from "@/lib/expressDesignLinks";
import { serverClockKnown, serverNow } from "@/lib/serverClock";
import { canRate } from "@/lib/rating";
import { pinGroups, pinStage, trackerOf } from "@/lib/orderTracker";
import { voucherCashBlocked } from "@/lib/voucherCashBlocked";
import { homePickupPlace, isHomePrinter, mappablePickup, printerPhrase } from "@/lib/homePrinter";
import { HOME_TAB } from "@/lib/receipt";
import { refundEntry } from "@/lib/refunds";
import { payCountdown } from "@/lib/whoPrints";
import { useExpress } from "@/store/express";
import { useExpressShops } from "@/store/expressShops";
import { useReceiptSends } from "@/store/expressReceipt";
import { useOrderIssueStatus } from "@/hooks/useOrderIssueStatus";
import { useSurvey } from "@/store/survey";
import { useRatingPrompt } from "@/store/ratingPrompt";

/**
 * An Express order after Place order (gridgo-client#443): one hero, a
 * four-stop rail, and only what the client can use right now — cancel while
 * no shop has accepted, the counter code once ready, the rating and Friend
 * Pass when it is done. Everything else stays on the full order screen.
 */
/**
 * The attempt a request moved away from, by the order it moved to: the next
 * panel names who refused and compares the price without reading it again.
 */
const previousAttempts = new Map<string, api.Order>();

/** Accept-first stages that wait on a shop or on GRIDGO: re-read even if a live update is missed. */
const POLLED_STAGES = ["waiting", "rerouted", "retrying", "checking_payment", "resend_checking", "discussing", "discussion_choice", "discussion_map"];
const POLL_MS = 5000;
/** The shop's steps after acceptance (printing, ready, handed over) come slower. */
const PIN_POLL_MS = 15000;

function OrderDetailsLink({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" className="gg-btn-secondary">
      <PrintSticker name="receipt" size={26} />
      <Text className="shrink text-center text-button text-text-primary">Order details</Text>
    </Pressable>
  );
}

export default function ExpressOrderRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return id === GUIDE_SAMPLE_ORDER_ID ? <SampleExpressOrder /> : <ExpressOrderScreen key={id} />;
}

/**
 * How to order's last tip (gridgo-client#441): a ready order drawn from
 * sample data with the real cards. Nothing here is read from GRIDGO.
 */
function SampleExpressOrder() {
  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 24 }}>
        <ExpressHero phase="ready" title="Ready!" line={`Show this code at ${SAMPLE_SHOP.name}.`} countdown={null} />
        <ExpressRail index={2} pickup />
        <GuideTarget step="express.pickup">
          <PickupCodeCard code={SAMPLE_PICKUP_CODE} />
        </GuideTarget>
        <ShopCard
          name={SAMPLE_SHOP.name}
          address={SAMPLE_SHOP.address}
          point={null}
          orderId={GUIDE_SAMPLE_ORDER_ID}
          showMap={false}
          canMessage={false}
        />
      </ScrollView>
    </Screen>
  );
}

function ExpressOrderScreen() {
  const router = useRouter();
  const { id, receipt, from } = useLocalSearchParams<{ id: string; receipt?: string; from?: string }>();
  const request = useOrderRequest(id);
  const [showPickup, openPickup] = useState(false);
  const [order, setOrder] = useState<api.Order | null>(null);
  const issueCheck = useOrderIssueStatus(order?.state === "issue_window_open" && !order.heldPayment ? order.id : null);
  const [refunds, setRefunds] = useState<api.Refund[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A read since this screen came into focus: the price discussion's choices wait for one (14BC3220).
  const [fresh, setFresh] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [closingAsFine, setClosingAsFine] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  // Set before the first await, so a second quick press cannot send a second request.
  const confirmSent = useRef(false);
  const [justRated, setJustRated] = useState(false);
  const [repicking, setRepicking] = useState(false);
  const [repickError, setRepickError] = useState<string | null>(null);
  const [previous, setPrevious] = useState<api.Order | null>(() => (id ? (previousAttempts.get(id) ?? null) : null));
  // "View order" leaves the accept-first panels for this screen's usual view.
  const [viewedReceiptOrder, setViewedReceiptOrder] = useState<string | null>(null);
  const now = useServerNow(1000);
  const shops = useExpressShops((state) => state.shops);

  const readSequence = useRef(0);
  const load = useCallback(async () => {
    if (!id) return;
    const sequence = ++readSequence.current;
    // A receipt whose answer never came waits for a read that started after it (store/expressReceipt).
    const token = useReceiptSends.getState().readStarted(id);
    try {
      const current = await api.getOrder(id);
      if (sequence !== readSequence.current) return;
      // Not (or no longer) an Express order: paper originals open their Drop-off card, others full details.
      if (!current.expressOrder) {
        if (current.orderType === "scan_copy") {
          router.replace({ pathname: "/order/[id]", params: { id: current.id } });
        } else {
          router.replace({ pathname: "/order/[id]", params: { id: current.id, full: "1" } });
        }
        return;
      }
      setOrder(current);
      useReceiptSends.getState().readSucceeded(id, token);
      setError(null);
      setFresh(true);
      setReadFailed(false);
      const refundList = await api.listOrderRefunds(id).catch(() => null);
      if (sequence === readSequence.current) setRefunds(refundList);
    } catch (failure) {
      if (sequence !== readSequence.current) return;
      useReceiptSends.getState().readFailed(id, token);
      setError(userFacingError(failure, "This order did not load. Try again."));
      // What was confirmed before may be gone now: the choices wait again, with Try again.
      setFresh(false);
      setReadFailed(true);
    }
  }, [id, router]);

  useLiveRefresh(["orders", "dispatch"], load, { refreshOnFocus: false });
  // Back from the background: GRIDGO's time and the order are read again before anything is sent.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void load();
    });
    return () => subscription.remove();
  }, [load]);

  // Persisted settings can predate a rollout change. Only a read on this focus
  // can expose a new replacement. Decisions and open payments remain accessible.
  const [replacementEnabled, setReplacementEnabled] = useState(false);
  // This screen's own settings read, lent to a shop recovery's top-up QR so it adds no read (review of #562).
  const [settingsState, setSettingsRead] = useState<{ settings: api.PlatformSettings | null; failed: boolean }>({ settings: null, failed: false });
  const settingsRead = useRef(0);
  const readSettings = useCallback(async () => {
    const sequence = ++settingsRead.current;
    try {
      const settings = await api.getSettings();
      if (settingsRead.current !== sequence) return;
      usePlatformSettings.getState().adopt(settings);
      setReplacementEnabled(settings.expressFileReplacementEnabled === true);
      setSettingsRead({ settings, failed: false });
    } catch {
      if (settingsRead.current !== sequence) return;
      setReplacementEnabled(false);
      setSettingsRead((current) => ({ settings: current.settings, failed: current.settings == null }));
    }
  }, []);
  useLiveRefresh(["settings"], readSettings, { refreshOnFocus: false });
  useFocusEffect(useCallback(() => {
    void readSettings();
    return () => {
      settingsRead.current++;
      setReplacementEnabled(false);
    };
  }, [readSettings]));
  const replacementDisabled = () => {
    setReplacementEnabled(false);
    void readSettings();
  };

  const stage = order ? acceptFirstStage(order, now) : "later";
  const nextId = order?.expressOrder?.request?.nextOrderId ?? order?.expressOrder?.reroute?.nextOrderId ?? null;

  // A moved attempt hands over to the live one: same request, the next shop.
  // Only from the top: an open chat over this screen hands the move back here (dismissTo).
  const focused = useScreenFocused();
  useEffect(() => {
    if (!focused || stage !== "follow" || !order || !nextId) return;
    previousAttempts.set(nextId, order);
    router.replace({ pathname: "/express/order/[id]", params: { id: nextId } });
  }, [focused, stage, order, nextId, router]);

  // Opened on a later attempt without the one before it in memory: read it once.
  const previousId = order?.expressOrder?.request?.previousOrderId ?? null;
  useEffect(() => {
    if (!previousId || previous?.id === previousId) return;
    let alive = true;
    api
      .getOrder(previousId)
      .then((value) => alive && setPrevious(value))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [previousId, previous?.id]);

  // The shop's minute and GRIDGO's check end on the server; a missed live update must not strand the panel.
  const replacement = order?.expressOrder?.fileReplacement;
  const polled = POLLED_STAGES.includes(stage) || !!replacement?.pending
    || replacement?.latest?.shopAnswer === "awaiting_payment" || replacement?.refund?.status === "owed";
  const pin = order ? pinStage(order) : "other";
  const pollEvery = polled ? POLL_MS : pin !== "other" ? PIN_POLL_MS : null;
  useEffect(() => {
    if (!pollEvery) return;
    const timer = setInterval(() => void load(), pollEvery);
    return () => clearInterval(timer);
  }, [pollEvery, load]);

  const adopt = useCallback(
    (result: api.ExpressActionResult) => {
      if (!order) return;
      if (result.orderId !== order.id) {
        previousAttempts.set(result.orderId, order);
        router.replace({ pathname: "/express/order/[id]", params: { id: result.orderId } });
        return;
      }
      setOrder({ ...order, state: result.state, expressOrder: result.expressOrder });
      void load();
    },
    [order, router, load],
  );
  useFocusEffect(
    useCallback(() => {
      setFresh(false);
      void load();
      return () => { readSequence.current++; };
    }, [load]),
  );

  // Opened from a link or after Place order replaced the flow: no stack to go
  // back through, so the header leads to Orders (same rule as order/[id]).
  const headerEscape = !router.canGoBack() ? (
    <Stack.Screen
      options={{
        headerLeft: () => <OrdersBackButton onPress={() => router.replace("/(tabs)/orders")} />,
      }}
    />
  ) : null;

  // One receipt destination: opened from order details, Order details goes back to it rather than stacking another.
  const details = () =>
    from === "order" && router.canGoBack()
      ? router.back()
      : router.push({ pathname: "/order/[id]", params: { id: id ?? "", full: "1", from: "express" } });

  if (error && !order) {
    return (
      <Screen edges={["bottom"]}>
        <View className="gg-page pt-6">
          <ErrorState label="Order not loaded" body={error} onRetry={() => void load()} />
        </View>
      </Screen>
    );
  }
  if (!order || !order.expressOrder) {
    return (
      <Screen edges={["bottom"]}>
        <View className="gg-page gap-3 pt-6" accessibilityRole="progressbar" accessibilityLabel="Loading your order">
          <SkeletonPill width="w-32" />
          <SkeletonLine width="w-3/4" height="h-7" />
          <SkeletonLine width="w-1/2" height="h-5" />
        </View>
      </Screen>
    );
  }

  // Cash was chosen before it closed for this voucher: no stage panel may ask for cash, the
  // on-the-way tap or a PIN. Its recovery is closed from here, so this outranks the recovery card.
  const blocked = voucherCashBlocked(order);
  if (blocked) {
    return (
      <VoucherCashBlockedScreen
        order={order}
        blocked={blocked}
        onChanged={() => void load()}
        onDetails={details}
        headerEscape={headerEscape}
      />
    );
  }

  // The shop cancelled (or GRIDGO moved the order): its choice outranks every panel that says it is printing (N1).
  if (expressShopRecoveryHeld(order)) {
    return (
      <ExpressShopRecovery
        order={order}
        refunds={refunds}
        settingsSource={{ ...settingsState, retry: () => void readSettings() }}
        onChanged={() => void load()}
        onDetails={details}
        headerEscape={headerEscape}
      />
    );
  }

  const replacementCard = (
    <ReplacementCard order={order} now={now} enabled={replacementEnabled} onDisabled={replacementDisabled} onResult={adopt} refresh={load} refunds={refunds} />
  );

  if (replacement?.pending || replacement?.latest?.shopAnswer === "awaiting_payment" || replacement?.refund?.status === "owed") {
    // Keep the order's own header and steps: this is the same order, mid-change (finding 4).
    const owed = replacement.refund?.status === "owed";
    return (
      <View className="flex-1 bg-canvas">
        <Stack.Screen options={{ title: "Order" }} />
        {headerEscape}
        {!owed && <SentStepLine current="done" />}
        <FormScreen contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Text className="text-h2 font-bold text-text-primary" accessibilityRole="header">
          {owed ? "Order cancelled" : replacement.pending ? "Waiting for the shop" : "Changing your file"}
        </Text>
        <OrderNotices order={order} />
        {replacementCard}
        <OrderDetailsLink onPress={details} />
        </FormScreen>
      </View>
    );
  }

  // "I'm on my way" orders (83C6494A): Order received, Ready, then the PIN. A receipt
  // still being checked keeps its own panel until View order.
  const showDetails = stage === "printing_receipt" && viewedReceiptOrder === order.id;
  if (pin !== "other" && (stage === "later" || showDetails)) {
    const issued = pin === "on_my_way" && !!pinGroups(order.expressOrder.pickupPin);
    if (request && (pin === "received" || (issued && !showPickup)) && trackerOf(order)) return (
      <FormScreen contentContainerStyle={{ padding: 18, gap: 16 }}>
        {headerEscape}
        <OrderNotices order={order} />
        <OrderSummary order={order} request={request} />
        {issued && <SecondaryButton label="Pickup map and directions" onPress={() => openPickup(true)} />}
        {replacementCard}
        <SecondaryButton label="Order details" onPress={details} />
      </FormScreen>
    );
    return (
      <>
        {headerEscape}
        <PickupPinScreen order={order} stage={pin} now={now} onResult={adopt} onDetails={details} />
        {replacementCard}
      </>
    );
  }

  if (stage !== "later" && stage !== "follow" && !showDetails) {
    return (
      <>
        {headerEscape}
        <AcceptFirstScreen
          order={order}
          previous={previous}
          now={now}
          onResult={adopt}
          onShowOrder={() => setViewedReceiptOrder(order.id)}
          openReceipt={receipt === "1"}
          fresh={fresh}
          readFailed={readFailed}
          onRead={() => void load()}
          focused={focused}
          onDetails={details}
          onFollow={(next) => {
            previousAttempts.set(next, order);
            router.replace({ pathname: "/express/order/[id]", params: { id: next } });
          }}
          replacementCard={
            <ReplacementCard
              order={order}
              now={now}
              enabled={replacementEnabled}
              onDisabled={replacementDisabled}
              onResult={adopt}
              refresh={load}
              refunds={refunds}
              plain
            />
          }
        />
      </>
    );
  }

  const express = order.expressOrder;
  const pickup = order.fulfillmentMode !== "delivery";
  const known = express.currentSupplierId ? shops[express.currentSupplierId] : undefined;
  // A home printer is named by its barangay; its pin never reaches the client.
  const home = isHomePrinter(order) || isHomePrinter(known);
  const meetAt = express.pickupPoint ?? null;
  const homePlace = home || meetAt
    ? meetAt
      ? { barangay: meetAt.barangay, street: pickupPointTitle(meetAt) }
      : homePickupPlace(order.pickup, order.barangay ?? known?.barangay ?? null)
    : null;
  // The order names its own shop (gridgo-api#484); the remembered map card covers an older API.
  const printer = home ? { printerType: "home", barangay: homePlace?.barangay ?? null } : order.shopName?.trim() ? { name: order.shopName.trim() } : known;
  const view = expressView(order, printerPhrase(printer) ?? null, now);
  // Without GRIDGO's time no figure is drawn: a fast phone clock would count a window down early.
  const clockKnown = serverClockKnown();
  const payLeft = clockKnown && view.phase === "pay_now" ? (payCountdown(express.payBy, now)?.label ?? null) : null;
  const canRepick = view.phase === "repick" || view.phase === "pay_expired";
  // A cancelled request that cost nothing goes back to the map with the same files and settings (UX review C-16).
  const chooseAgain = view.phase === "cancelled" && !express.refundRequired && !replacement?.refund;
  const refund = refunds ? refundEntry(order, refunds, now) : null;
  const countdown = clockKnown && (view.phase === "sending" || view.phase === "moved") ? acceptCountdown(express.acceptBy, now) : null;
  const point = mappablePickup(order.pickup ?? known?.location ?? null, home);
  const done = view.phase === "done";
  const groupMode = pickup ? "pickup" : "delivery";
  const groupStep = order.groupOrder && view.railIndex != null
    ? trackingIndex(express.status, order.state, groupMode) : null;
  const cutoff = Date.parse(order.issueWindowExpiresAt ?? "");
  const windowOpen = order.state === "issue_window_open" && !(clockKnown && now >= cutoff);
  const reportProblem = () => {
    if (windowOpen) useSurvey.getState().requestReport(order.id);
    details();
  };
  // Express may be rated as soon as it is picked up (`tracker.ratingDue`); other orders once the window closes.
  const rateable = !justRated && canRate(order);

  // Same files and settings, back on "Who prints it?" (A3 never moves by itself).
  const repick = async () => {
    setRepicking(true);
    setRepickError(null);
    const failure = await useExpress.getState().startRepick(order);
    setRepicking(false);
    if (failure) {
      setRepickError(failure);
      return;
    }
    router.push("/express");
  };

  const confirm = async () => {
    if (confirmSent.current) return;
    if (!windowOpen || issueCheck.status !== "clear" || (serverClockKnown() && serverNow().getTime() >= cutoff)) {
      setClosingAsFine(false);
      void load();
      return;
    }
    confirmSent.current = true;
    setConfirming(true);
    setCloseError(null);
    try {
      setOrder(await api.confirmDelivery(order.id));
    } catch (failure) {
      // Offline, or GRIDGO refused (an open issue, a payout hold): said beside All good, which stays usable.
      if (failure instanceof api.ApiError && failure.message === "issue_open") issueCheck.retry();
      setCloseError(userFacingError(failure, CLOSE_AS_FINE_FAILED));
    } finally {
      confirmSent.current = false;
      setConfirming(false);
      setClosingAsFine(false);
    }
  };

  // FormScreen, not a ScrollView: an A3 order asks for the payment reference here.
  // The links that went with the files (gridgo-client#594): what the shop opens beside them.
  const designLinks = expressOrderLinks(order);

  return (
    <FormScreen contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 24 }}>
      {/* The accept-first panels title the header per stage; this view takes its own name back. */}
      {isAcceptFirst(express) ? <Stack.Screen options={{ title: "Order" }} /> : null}
      {headerEscape}
      {request && (done || view.phase === "ready" || view.phase === "printing") &&
        <OrderSummary order={order} request={request} />}
      <ExpressHero phase={view.phase} title={view.title} line={view.line} countdown={countdown} payCountdown={payLeft} />
      <OrderNotices order={order} />
      {groupStep != null ? (
        <GroupRail index={groupStep} mode={groupMode} />
      ) : view.railIndex != null ? <ExpressRail index={view.railIndex} pickup={pickup} /> : null}

      {replacementCard}

      {view.phase === "pay_now" ? (
        <PaymentPanel order={order} installment="downpayment" onSubmitted={setOrder} expressResume />
      ) : null}
      {canRepick || chooseAgain ? (
        <View className="gap-2">
          <PrimaryButton
            label={repicking ? "Opening your files…" : chooseAgain ? "Choose another shop" : "Pick a printer"}
            disabled={repicking}
            onPress={() => void repick()}
          />
          {repickError ? (
            <Text className="text-caption text-error" accessibilityRole="alert">
              {repickError}
            </Text>
          ) : null}
          {chooseAgain ? (
            <Pressable onPress={() => router.dismissTo(HOME_TAB)} accessibilityRole="link" className="min-h-11 items-center justify-center">
              <Text className="text-body font-medium text-text-primary underline">Back to Home</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {!request && view.phase === "ready" && express.pickupCode ? <PickupCodeCard code={express.pickupCode} /> : null}

      {view.phase !== "cancelled" && !done && !canRepick && homePlace ? (
        <HomePrinterCard
          place={homePlace}
          pickup={pickup}
          orderId={order.id}
          canMessage={!["checking", "sending", "moved"].includes(view.phase)}
        />
      ) : view.phase !== "cancelled" && !done && !canRepick ? (
        <ShopCard
          name={order.shopName?.trim() || known?.name || null}
          address={known?.address ?? null}
          point={pickup ? point : null}
          orderId={order.id}
          showMap={view.phase === "ready"}
          canMessage={!["checking", "sending", "moved"].includes(view.phase)}
        />
      ) : null}

      {view.phase === "on_the_way" ? (
        <SecondaryButton label="Track delivery" onPress={details} />
      ) : null}

      {view.cancellable && refund?.kind === "eligible" ? (
        <SecondaryButton
          label="Cancel for free"
          onPress={() => router.push({ pathname: "/order/refund-request", params: { orderId: order.id } })}
        />
      ) : null}

      {view.phase === "cancelled" && express.refundRequired && !replacement?.refund && refund?.kind === "eligible" ? (
        <SecondaryButton
          label="Get your money back"
          onPress={() => router.push({ pathname: "/order/refund-request", params: { orderId: order.id } })}
        />
      ) : null}
      {!replacement?.refund && refund?.kind === "open" ? (
        <SecondaryButton
          label="See your refund"
          onPress={() => router.push({ pathname: "/order/refund", params: { orderId: order.id, refundId: refund.refund.id } })}
        />
      ) : null}

      {order.heldPayment && order.state === "issue_window_open" ? (
        <IssueWindowCard order={order} onUpdated={setOrder} onRefresh={() => void load()} />
      ) : done && windowOpen && !order.heldPayment && issueCheck.status === "reported" ? (
        <SecondaryButton label="View your report" onPress={reportProblem} />
      ) : done && windowOpen && !order.heldPayment && issueCheck.status === "unknown" ? (
        <ErrorState label="Could not check reports" body="Check again before confirming your order." onRetry={issueCheck.retry} />
      ) : done && windowOpen && !order.heldPayment && issueCheck.status === "checking" ? (
        <Text accessibilityRole="progressbar" className="text-body text-text-secondary">Checking reports…</Text>
      ) : done && windowOpen && !order.heldPayment ? (
        <View className="gap-2">
          <SecondaryButton
            label={confirming ? "Saving…" : "All good"}
            disabled={confirming}
            onPress={() => setClosingAsFine(true)}
          />
          {closeError ? (
            <Text className="text-caption text-error" accessibilityRole="alert">
              {closeError}
            </Text>
          ) : null}
          {/* The same close-as-fine step a delivery asks (prodqa 1206): it ends the check window. */}
          <ConfirmDialog
            visible={closingAsFine}
            question={`Close ${order.title} as fine?`}
            body={CLOSE_AS_FINE_BODY}
            confirmLabel="Yes, everything is fine"
            cancelLabel="Not yet"
            busy={confirming}
            onConfirm={() => void confirm()}
            onCancel={() => setClosingAsFine(false)}
          />
          <Pressable onPress={reportProblem} disabled={confirming} accessibilityRole="link" className="min-h-11 items-center justify-center">
            <Text className="text-body font-medium text-text-primary">Report a problem</Text>
          </Pressable>
        </View>
      ) : null}
      {done && rateable ? (
        <AfterPickupRating
          order={order}
          onReportProblem={windowOpen && (order.heldPayment?.status === "held" || (!order.heldPayment && issueCheck.status === "clear")) ? reportProblem : undefined}
          onRated={() => {
            setJustRated(true);
            setOrder((current) => current && { ...current, rated: true });
          }}
        />
      ) : null}
      {justRated ? (
        <Text className="text-body text-text-secondary" accessibilityLiveRegion="polite">
          Thanks. Your rating is in.
        </Text>
      ) : null}
      {done ? <FriendPassCard /> : null}

      {designLinks.length ? (
        <View className="gg-card gap-1" accessibilityLabel="Design links sent with your files">
          <Text className="text-body-lg font-medium text-text-primary">Design links</Text>
          <Text className="text-caption text-text-muted">Sent to the shop with your files.</Text>
          {designLinks.map((link) => (
            <DesignLinkRow key={`${link.formatCode}:${link.url}`} link={link} />
          ))}
        </View>
      ) : null}

      <OrderDetailsLink onPress={details} />
    </FormScreen>
  );
}

/**
 * Rate the shop (report 18CA1296): the panel pops up once, right after the
 * PIN hand-over; Not now leaves the same form as a card on this page.
 */
function AfterPickupRating({
  order,
  onRated,
  onReportProblem,
}: {
  order: api.Order;
  onRated: () => void;
  onReportProblem?: () => void;
}) {
  const facts = useShopFacts(order);
  const hydrated = useRatingPrompt((state) => state.hydrated);
  const skipped = useRatingPrompt((state) => state.skipped.includes(order.id));
  if (!hydrated) return null;
  const skip = () => useRatingPrompt.getState().skip(order.id);
  return (
    <RatingForm
      key={order.id}
      shop={{ name: facts.name, home: facts.home, logoUrl: facts.logoUrl, logoCacheKey: facts.logoCacheKey, named: facts.name !== "the shop" }}
      orderId={order.id}
      onRated={onRated}
      onSkip={skipped ? undefined : skip}
      onReportProblem={onReportProblem && (() => {
        skip();
        onReportProblem();
      })}
    />
  );
}
