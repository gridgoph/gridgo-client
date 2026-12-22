import { Stack, useRouter } from "expo-router";
import {
  AlertCircle,
  Check,
  CircleAlert,
  Info,
  MessageSquare,
  Navigation,
  Phone,
  Printer,
  Radio,
  Receipt,
  RotateCw,
  Search,
  TimerOff,
} from "lucide-react-native";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState, Image, Keyboard, Linking, Text, useWindowDimensions, View } from "react-native";

import { useScreenFocused } from "@/hooks/useScreenFocused";
import { OrderNotices } from "@/components/OrderNotices";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { NoDealSheet, useNoDealMap } from "@/components/express/PriceDiscussion";
import { DeliveryMap } from "@/components/DeliveryMap";
import {
  BottomPanel,
  CountdownRing,
  MoneyBox,
  PrimaryButton,
  SecondaryButton,
  SentStepLine,
  StepList,
  type StepState,
  TitleMark,
} from "@/components/express/AcceptFirstParts";
import { PrinterMap } from "@/components/express/PrinterMap";
import { QR_BOX_WIDTH, QrAmountCard } from "@/components/express/QrAmountCard";
import { TextField } from "@/components/form/TextField";
import { PrintSticker } from "@/components/PrintSticker";
import { ReceiptProofViewer } from "@/components/ReceiptProofViewer";
import { Pressable } from "@/components/Pressable";
import { paymentQrFromSettings, paymentQrImageSource } from "@/components/QrPaySheet";
import { usePaymentProof } from "@/hooks/usePaymentProof";
import { usePickerResume } from "@/store/pickerResume";
import { useThemeColors } from "@/hooks/useTheme";
import { serverClockKnown, serverNow } from "@/lib/serverClock";
import * as api from "@/lib/api";
import { expressPillCompact } from "@/lib/headerTitle";
import { ASK_STEPS, ASK_WAIT_LINE, askNoDealLine, askNoDealTitle, isAskPriceOrder } from "@/lib/askPrice";
import { isKnockOrder, knockOrderMoveLine } from "@/lib/knock";
import {
  acceptFirstStage,
  backdropPinCards,
  candidateRows,
  clockFraction,
  CLOCK_CHECKING,
  clockLabel,
  defaultPayMethod,
  metresLine,
  moneyRows,
  nextInSortLabel,
  offeredShopPin,
  payChoices,
  perPageMinor,
  pickupPointTitle,
  priceAgainst,
  priceCheckWords,
  qrReleaseLine,
  readyInLine,
  refusalLine,
  refusalOf,
  refusedShopsLine,
  exhaustedLine,
  rerouteErrorLine,
  reviewHoursLine,
  unavailableQrLine,
  shopFactsLine,
  shopOfRound,
  shortPesos,
  stageStep,
  stageTitle,
  walkLine,
  type AcceptFirstStage,
} from "@/lib/acceptFirst";
import { CALL_LATER } from "@/lib/expressChat";
import { directionsUrl } from "@/lib/expressOrder";
import { acceptWindowWords } from "@/lib/express";
import { orderReadyAt, paidInFull, paymentConfirmed } from "@/lib/orderTracker";
import {
  ALREADY_PAID_LINE,
  deadlinePassed,
  RECEIPT_NOT_CONFIRMED,
  RECEIPT_UNCERTAIN,
  receiptRefusal,
  receiptRejection,
  rejectionReasonLine,
  receiptOutcome,
  RECEIPT_KEPT,
  resendClosedWords,
  resendWaitLine,
  type ReceiptRejection,
} from "@/lib/expressResend";
import { isHomePrinter, mappablePickup } from "@/lib/homePrinter";
import { photoVariant } from "@/lib/photoLinks";
import { checkPaymentReference } from "@/lib/payment";
import { savePaymentQrToPhotos, saveQrMessage, SAVE_QR_A11Y, SAVE_QR_LABEL } from "@/lib/savePaymentQr";
import { DISCUSSION_SECONDS, latestLowered, loweredTotalLine, noDealInTimeLine, priceChangesOf, priceDiscussionOf, productOf } from "@/lib/priceDiscussion";
import { addReceiptAgainLine, alreadyPaidLine, CASH_AFTER_QR, heldAmountMinor, mismatchReviewLine, PAY_START_FAILED, PAY_STARTING, priceChangedLine, SAVED_PAY_READ_FAILED } from "@/lib/expressPayStart";
import { useExpressPayStart } from "@/store/expressPayStart";
import { expressSplit } from "@/lib/expressMoneySplit";
import { EXPRESS_SERVICE_FEE_LABEL, expressShowsServiceFee } from "@/lib/serviceFee";
import { apiErrorCode } from "@/lib/whoPrints";
import { blocked, needsCheckAgain, proofAmountFor, receiptAttemptKey, receiptDraftKey, useAcceptFirstPayment, useQrShown, useReceiptSends } from "@/store/expressReceipt";
import { draftOf } from "@/store/checkoutPayment";
import { useExpress } from "@/store/express";
import { useExpressRequest, type ExpressRequestContext } from "@/store/expressRequest";
import { useExpressShops } from "@/store/expressShops";
import { CheckboxRow } from "@/components/form/CheckboxRow";
import { needsReplacementAcknowledgement, replacementRule } from "@/lib/expressReplacement";
import { usePlatformSettings } from "@/store/platformSettings";

/**
 * The QR terms the client paid under. They leave the projection once the
 * receipt is in, and the checking panel still says them.
 */
const qrTerms = new Map<string, Pick<api.ExpressPayOption, "instantMaxMinor" | "reviewHours">>();

/** The accept-first receipt: its own draft per account and order (`store/expressReceipt.ts`). */
export { useAcceptFirstPayment };

/** Opens the order's chat with its shop (2F969819). */
function useOpenShopChat(orderId: string) {
  const router = useRouter();
  return () => router.push({ pathname: "/order/shop-chat", params: { orderId } });
}

type Props = {
  order: api.Order;
  /** The attempt before this one, when the request moved: who refused, and the price it had. */
  previous: api.Order | null;
  now: number;
  /** A route answer: the same order changed, or the request moved to a new one. */
  onResult: (result: api.ExpressActionResult) => void;
  /** Leave the panels for the order screen (View order). */
  onShowOrder: () => void;
  /** Opened from Home's "Finish paying" card: straight to the QR receipt (gridgo-client#548). */
  openReceipt?: boolean;
  /** A read since the screen came into focus confirmed the order; price choices wait for it (14BC3220). */
  replacementCard?: React.ReactNode;
  fresh?: boolean;
  readFailed?: boolean;
  onRead?: () => void;
  /** Order details: back to it when it is underneath, else pushed (one receipt destination). */
  onDetails?: () => void;
  /** Open the attempt this request moved to, only when the client asks (a kept receipt holds the screen). */
  onFollow?: (nextOrderId: string) => void;
  /** False while another screen (the shop chat) is on top: nothing starts paying behind it. */
  focused?: boolean;
};

/** What a shop the phone cannot name is called. */
const UNNAMED_SHOP = "the shop";

export type ShopFacts = {
  name: string;
  home: boolean;
  card: api.ExpressShop | null;
  /** The shop's signed logo: the order's own, else the map card's. Never a home printer's. */
  logoUrl: string | null;
  /** Cache key matching `logoUrl` (`thumbCacheKey ?? fileId`). */
  logoCacheKey: string | null;
};

/**
 * Who prints it. The order names its own shop (`shopName`, `logo`,
 * gridgo-api#484), so a phone that never saw the map still knows it; the map
 * card or the remembered shop fills in for an older API. A home printer is
 * never named here and never carries a logo.
 */
export function shopOf(
  supplierId: string | null | undefined,
  context: ExpressRequestContext | null,
  known: ReturnType<typeof useExpressShops.getState>["shops"],
  order?: Pick<api.Order, "supplierId" | "shopName" | "logo"> | null,
): ShopFacts {
  const card = context?.cards.find((row) => row.supplierId === supplierId) ?? null;
  const remembered = supplierId ? known[supplierId] : undefined;
  const home = isHomePrinter(card) || isHomePrinter(remembered);
  // The order's identity belongs to its current shop only, never an earlier attempt's.
  const own = order && supplierId && order.supplierId === supplierId ? order : null;
  const ownName = own?.shopName?.trim() || null;
  const name = home ? "Home printer" : (ownName ?? card?.name ?? remembered?.name ?? UNNAMED_SHOP);
  const ownLogo = photoVariant(own?.logo, "thumb");
  const cardLogo = photoVariant(card?.logo, "thumb");
  const logo = home ? null : (ownLogo.url ? ownLogo : cardLogo);
  const logoUrl = logo?.url ?? null;
  const logoCacheKey = logoUrl ? (logo?.cacheKey ?? null) : null;
  return { name, home, card, logoUrl, logoCacheKey };
}

/**
 * Accept-first Express after Send (report DCF1099B): the map stays behind
 * and one bottom panel says where the request is — waiting for the shop,
 * moving on, asking about a higher price, three shops tried, accepted and
 * paying, or GRIDGO checking the receipt. The map gives way first; a panel
 * taller than the screen scrolls (`BottomPanel`).
 */
export function AcceptFirstScreen({ order, previous, now, onResult, onShowOrder, openReceipt = false, fresh = true, readFailed = false, onRead, onDetails, onFollow, replacementCard, focused = true }: Props) {
  const express = order.expressOrder as api.ExpressOrder;
  const stage = acceptFirstStage(order, now);
  const requestId = express.request?.requestId ?? order.id;
  const context = useExpressRequest((state) => state.requests[requestId] ?? null);
  const known = useExpressShops((state) => state.shops);
  const shop = shopOf(order.supplierId ?? express.currentSupplierId, context, known, order);
  const home = shop.home || Boolean(express.pickupPoint);
  // Only a tap is held here: the default follows the live options, which arrive only once the shop accepts.
  // Coming back for the receipt is coming back to QR, whatever the default is.
  const [chosen, setMethod] = useState<"cash_at_pickup" | "qr_ph" | null>(openReceipt ? "qr_ph" : null);
  const offered = express.payment?.options ?? null;
  const choices = payChoices(offered?.methods);
  const selected = chosen && choices[chosen === "qr_ph" ? "qr" : "cash"].available ? chosen : defaultPayMethod(offered);
  const availableQr = choices.qr.available ? "qr_ph" : null;
  // A new receipt after GRIDGO rejected one says so in the header too, and is QR only: cash would
  // release the shop, whatever options a later price change brings back (gridgo-api#573).
  const resending = stage === "pay" && receiptRejection(order, now)?.status === "send";
  const method = home || order.payments?.initial?.simulated || resending ? availableQr : selected;
  const { fontScale } = useWindowDimensions();
  const compact = expressPillCompact(fontScale);
  const title = resending
    ? (compact ? "New receipt" : "Send a new receipt")
    : stage === "printing_receipt" && express.status === "accepted"
      ? "Accepted"
      : stageTitle(stage, { shop: home ? "Home printer" : shop.name, home, method: home ? "qr_ph" : method, compact });
  const router = useRouter();
  // An older GRIDGO's answer, a refusal or a failure lasts only this visit to Pay.
  useEffect(() => () => useExpressPayStart.getState().leave(order.id), [order.id]);

  return (
    <View className="flex-1 bg-canvas">
      <Stack.Screen options={{ title }} />
      <SentStepLine current={stageStep(stage)} />
      <View className="min-h-4 flex-1">
        <MapBackdrop order={order} context={context} pickupPoint={express.pickupPoint ?? null} />
      </View>
      {/* A new stage is a new panel: it opens at its top, not at the old one's scroll offset. */}
      <BottomPanel stage={stage}>
        <OrderNotices order={order} compact />
        <StagePanel
          stage={stage}
          order={order}
          previous={previous}
          now={now}
          shop={shop}
          home={home}
          context={context}
          method={method}
          onMethod={(value) => {
            // The amount on screen as the client taps into QR (review of #558, finding 2).
            if (value === "qr_ph") useExpressPayStart.getState().prepare(order.id, offered?.amountMinor);
            setMethod(value);
          }}
          focused={focused}
          onResult={onResult}
          onShowOrder={onShowOrder}
          openReceipt={openReceipt}
          onRead={onRead}
          onDetails={onDetails ?? (() => router.push({ pathname: "/order/[id]", params: { id: order.id, full: "1" } }))}
          onFollow={onFollow ?? ((id) => router.replace({ pathname: "/express/order/[id]", params: { id } }))}
        />
        {replacementCard}
      </BottomPanel>
      {stage === "discussion_choice" ? (
        <NoDealSheet
          order={order}
          shop={home ? "the home printer" : shop.name}
          fresh={fresh}
          readFailed={readFailed}
          onRetryRead={() => onRead?.()}
          onResult={onResult}
          onClose={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/orders"))}
        />
      ) : null}
    </View>
  );
}

export function MapBackdrop({
  order,
  context,
  pickupPoint,
}: {
  order: api.Order;
  context: ExpressRequestContext | null;
  pickupPoint: api.ExpressPickupPoint | null;
}) {
  const place = context?.place ?? null;
  const knownShops = useExpressShops((state) => state.shops);
  // A map is the heaviest thing on the phone: it steps aside while a picker is in front (gridgo-client#548).
  const picking = usePickerResume((state) => state.attempt !== null);
  if (picking) return <View testID="express-map-resting" className="flex-1 bg-surface-variant" />;
  if (pickupPoint) {
    return (
      <DeliveryMap
        pickup={{ lat: pickupPoint.lat, lng: pickupPoint.lng, label: "Pickup point" }}
        pickupMark="P"
        dropoff={place ? { lat: place.lat, lng: place.lng, label: "You" } : null}
        rider={null}
        stale={false}
        route={[]}
        routed={false}
        fill
        hideZoom
      />
    );
  }
  if (!place) {
    // Reopened without the request's map in memory: the shop's own pin still
    // stands, except on a price check, where the offered shop's pin stands if
    // the client saw it, and no pin otherwise (review of C-07).
    const offered = offeredShopPin(order, knownShops);
    if (offered === "none") return <View testID="express-map-blank" className="flex-1 bg-surface-variant" />;
    const shop = offered ?? mappablePickup(order.pickup ?? null, isHomePrinter(order));
    if (shop) {
      return (
        <DeliveryMap
          pickup={{ lat: shop.lat, lng: shop.lng, label: "Shop" }}
          dropoff={null}
          rider={null}
          stale={false}
          route={[]}
          routed={false}
          fill
          hideZoom
        />
      );
    }
    return <View className="flex-1 bg-surface-variant" />;
  }
  // Offered a pricier shop, the map lights that shop, not the one that said no (UX review C-07).
  const offered = order.expressOrder?.reroute?.status === "price_check" ? (order.expressOrder.reroute.candidate?.supplierId ?? null) : null;
  const current = offered ?? order.supplierId ?? order.expressOrder?.currentSupplierId ?? null;
  // The lit shop carries the live order total (after price lowering or change) or the offered candidate's total.
  const cards = backdropPinCards(context?.cards ?? [], order);
  return (
    <PrinterMap
      place={place}
      cards={cards}
      selectedId={current}
      minimumMinor={null}
      deliveryMinimumMinor={context?.deliveryMinimumMinor ?? null}
      padBottom={0}
      recenterKey={0}
      onPrinter={() => undefined}
    />
  );
}

type PanelProps = {
  stage: AcceptFirstStage;
  order: api.Order;
  previous: api.Order | null;
  now: number;
  shop: ShopFacts;
  home: boolean;
  context: ExpressRequestContext | null;
  method: "cash_at_pickup" | "qr_ph" | null;
  onMethod: (method: "cash_at_pickup" | "qr_ph") => void;
  onResult: (result: api.ExpressActionResult) => void;
  onShowOrder: () => void;
  openReceipt?: boolean;
  /** Read the order again: a refusal said it moved on. */
  onRead?: () => void;
  onDetails?: () => void;
  onFollow?: (nextOrderId: string) => void;
  /** False while another screen is on top: nothing starts paying behind it. */
  focused?: boolean;
};

function StagePanel(props: PanelProps) {
  switch (props.stage) {
    case "waiting":
      return <WaitingPanel {...props} />;
    case "rerouted":
      return <ReroutedPanel {...props} />;
    case "price_check":
      return <PriceCheckPanel {...props} />;
    case "exhausted":
      return <ExhaustedPanel {...props} />;
    case "retrying":
      return <RetryingPanel {...props} />;
    case "discussing":
      return <DiscussingPanel {...props} />;
    case "discussion_choice":
      return <NoDealPanel {...props} />;
    case "discussion_map":
      return <NoDealMapPanel {...props} />;
    case "pay":
      if (!props.method) {
        const qr = props.order.expressOrder?.payment?.options?.methods.find((option) => option.method === "qr_ph");
        return (
          <View accessibilityLiveRegion="polite" className="gap-2">
            <Text className="text-h3 font-bold text-text-primary">Payment unavailable</Text>
            <Text className="text-body text-text-secondary">{unavailableQrLine(qr)}</Text>
          </View>
        );
      }
      // GRIDGO's own figure for this payment, or the refresh state: never the order total (review of #557).
      if (props.order.expressOrder?.payment?.options?.amountMinor == null) return <AmountChecking onRead={props.onRead} />;
      return props.home ? <HomePayPanel {...props} /> : props.method === "qr_ph" ? <QrPanel {...props} /> : <CashPanel {...props} />;
    case "checking_payment":
      return <CheckingPaymentPanel {...props} />;
    case "printing_receipt":
      return <PrintingReceiptPanel {...props} />;
    case "pay_expired":
      return <PayExpiredPanel order={props.order} now={props.now} />;
    case "resend_receipt":
      return <ResendReceiptPanel {...props} />;
    case "resend_checking":
      return <ResendCheckingPanel {...props} />;
    case "resend_closed":
      return <ResendClosedPanel {...props} />;
    case "receipt_kept":
      return <ReceiptKeptPanel {...props} />;
    default:
      return null;
  }
}

/** A payment sent with no readable answer: whether GRIDGO has it is unknown until the order is read. */
const PAY_UNCERTAIN = "The app could not tell whether GRIDGO got that. Checking your order now.";

/**
 * One request action at a time, with its error said in the panel. A payment
 * passes `onUnknown`: then only a 4xx GRIDGO answered is a refusal, and any
 * other failure (an unreadable 200, a 5xx, a timeout) reads the order.
 */
function useRequestAction(onResult: (result: api.ExpressActionResult) => void, onUnknown?: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Set before the first await: a second tap in the same frame sends nothing.
  const running = useRef(false);
  const run = async (key: string, action: () => Promise<api.ExpressActionResult>) => {
    if (running.current) return;
    running.current = true;
    setBusy(key);
    setError(null);
    try {
      onResult(await action());
    } catch (failure) {
      if (onUnknown && receiptOutcome(failure, () => true).kind === "uncertain") {
        setError(PAY_UNCERTAIN);
        onUnknown();
        return;
      }
      setError(rerouteErrorLine(apiErrorCode(failure)));
    } finally {
      running.current = false;
      setBusy(null);
    }
  };
  return { busy, error, run };
}

function ErrorLine({ text }: { text: string | null }) {
  return text ? (
    <Text className="text-caption text-error" accessibilityRole="alert">
      {text}
    </Text>
  ) : null;
}

/** Cancel request: asked first, because it ends the request for every shop. */
function CancelDialog({
  open,
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      visible={open}
      question="Cancel this request?"
      body="The shop stops checking it. Nothing was charged."
      confirmLabel="Cancel request"
      cancelLabel="Keep waiting"
      tone="destructive"
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onClose}
    />
  );
}

/** The way on from a paid request that cannot be cancelled here: GRIDGO support. */
function MessageGridgoLink() {
  const router = useRouter();
  return (
    <Pressable onPress={() => router.push("/chat")} accessibilityRole="button" className="min-h-11 items-center justify-center">
      <Text className="text-body font-medium text-text-primary underline">Message GRIDGO</Text>
    </Pressable>
  );
}

/** "Pick a shop myself": the same files on the map, the request kept. */
function usePickMyself(order: api.Order, context: ExpressRequestContext | null) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async () => {
    setBusy(true);
    setError(null);
    const failure = await useExpress.getState().startRequestPick(order, context?.place ?? null);
    setBusy(false);
    if (failure) {
      setError(failure);
      return;
    }
    router.push("/express");
  };
  return { busy, error, pick };
}

function WaitingPanel({ order, now, shop, onResult }: PanelProps) {
  const colors = useThemeColors();
  const express = order.expressOrder as api.ExpressOrder;
  // The window GRIDGO gave this shop; an order without it names no duration (C7).
  const windowSeconds = express.acceptWindowSeconds && express.acceptWindowSeconds > 0 ? express.acceptWindowSeconds : null;
  const window = windowSeconds ?? 60;
  const clock = clockLabel(express.acceptBy, now) ?? "0:00";
  const openChat = useOpenShopChat(order.id);
  const [asking, setAsking] = useState(false);
  const action = useRequestAction(onResult);
  const facts = shopFactsLine({ zone: shop.card?.zone?.label ?? null, rating: shop.card?.rating ?? null });
  // A shop by its first word; an unnamed one stays "the shop", never "the" (C7).
  const short = shop.home ? "printer" : shop.name === UNNAMED_SHOP ? UNNAMED_SHOP : shop.name.split(" ")[0];
  // Ask price (gridgo-api#530): the shop has GRIDGO's minute to send its prices, and none exists yet.
  const ask = isAskPriceOrder(order);
  // Moved to a new shop after paying (finding C7). Paid in full: nothing is
  // left to pay. A confirmed downpayment: the balance comes later. Either
  // way GRIDGO refuses to cancel (409 express_cancel_unavailable).
  const paid = paidInFull(order);
  const paidSome = paymentConfirmed(order);
  const payStep: { label: string; state: StepState } = paid
    ? { label: "Already paid", state: "done" }
    : paidSome
      ? { label: "Downpayment paid, balance later", state: "done" }
      : { label: express.priceMode === "fixed" ? "Pay the listed price after acceptance"
          : express.priceMode === "discussion" ? "You can discuss the price before paying"
          : "You pay once they accept", state: "next" };
  // A knocked order is for this shop only: GRIDGO never moves it (gridgo-api S4).
  const moveLine = isKnockOrder(order)
    ? knockOrderMoveLine(windowSeconds ? acceptWindowWords(windowSeconds) : null)
    : windowSeconds
      ? `No answer in ${acceptWindowWords(windowSeconds)}, or they say no? We send it to the next nearest open shop automatically.`
      : "If they don't answer in time, or say no, we send it to the next nearest open shop automatically.";
  return (
    <>
      <View className="flex-row items-center gap-4">
        <CountdownRing label={clock} fraction={clockFraction(express.acceptBy, window, now)} />
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary" numberOfLines={2}>
            {ask ? `Asking ${shop.name} for prices` : `Asking ${shop.name}`}
          </Text>
          {facts ? <Text className="text-body text-text-secondary">{facts}</Text> : null}
        </View>
      </View>
      <StepList
        steps={
          ask
            ? [
                { label: ASK_STEPS[0], state: "done" },
                { label: ASK_STEPS[1], state: "current" },
                { label: ASK_STEPS[2], state: "next" },
              ]
            : [
                { label: "Sent to the shop", state: "done" },
                { label: "Shop is checking your files", state: "current" },
                payStep,
              ]
        }
      />
      <View className="flex-row gap-2">
        <RotateCw size={16} color={colors.brand} strokeWidth={2} aria-hidden />
        <Text className="min-w-0 flex-1 text-caption text-text-secondary">
          {ask
            ? ASK_WAIT_LINE
            : `${moveLine}${paidSome ? "" : " Nothing is charged."}`}
        </Text>
      </View>
      <View className="flex-row gap-2">
        <SecondaryButton
          filled
          label={`Message ${short}`}
          onPress={openChat}
          icon={<MessageSquare size={18} color={colors.accentOn} strokeWidth={2} aria-hidden />}
        />
        <View style={{ flexBasis: "34%" }}>
          <SecondaryButton
            label="Call"
            disabled
            accessibilityHint={CALL_LATER}
            onPress={() => undefined}
            icon={<Phone size={18} color={colors.textPrimary} strokeWidth={2} aria-hidden />}
          />
        </View>
      </View>
      <Text className="-mt-1 text-right text-caption text-text-muted">{CALL_LATER}</Text>
      {paid ? (
        <PrimaryButton label="Already paid" onPress={() => undefined} disabled />
      ) : paidSome ? null : (
        <PrimaryButton label={ask ? "Pay · after you agree a price" : "Pay · after they accept"} onPress={() => undefined} disabled />
      )}
      <ErrorLine text={action.error} />
      {paidSome ? (
        <MessageGridgoLink />
      ) : (
        <Pressable
          onPress={() => setAsking(true)}
          accessibilityRole="button"
          className="min-h-11 items-center justify-center"
        >
          <Text className="text-body font-medium text-text-primary underline">Cancel request</Text>
        </Pressable>
      )}
      <CancelDialog
        open={asking}
        busy={action.busy === "cancel"}
        onClose={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          void action.run("cancel", () => api.cancelExpressRequest(order.id));
        }}
      />
    </>
  );
}

/** Orders whose chat this phone already opened for a discussion: the waiting screen hands over once. */
const chatsOpened = new Set<string>();

/** "the shop" opens a sentence as "The shop"; a shop's own name is left as it is. */
function sentenceStart(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * The shop asked to discuss the price (14BC3220): the chat opens by itself,
 * once; back here the panel says the clock is paused and leads back to it.
 */
function DiscussingPanel({ order, now, shop, onResult }: PanelProps) {
  const colors = useThemeColors();
  const discussion = priceDiscussionOf(order);
  const product = productOf(order, discussion);
  const openChat = useOpenShopChat(order.id);
  const action = useRequestAction(onResult);
  const [asking, setAsking] = useState(false);
  const priced = discussion?.status === "price_sent";
  const deadline = discussion?.deadlineAt ?? null;
  // Only from the top: under an open chat this screen must not push a second one.
  const focused = useScreenFocused();
  useEffect(() => {
    if (!focused || chatsOpened.has(order.id)) return;
    chatsOpened.add(order.id);
    openChat();
    // Only the discussion arriving opens the chat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id, focused]);
  return (
    <>
      <View className="flex-row items-center gap-4">
        {serverClockKnown() ? (
          <CountdownRing label={clockLabel(deadline, now) ?? "0:00"} fraction={clockFraction(deadline, DISCUSSION_SECONDS, now)} />
        ) : (
          // Without GRIDGO's time any figure is the phone's guess (supplier#340): no number, GRIDGO ends it.
          <CountdownRing label="…" fraction={1} spoken="Checking the time left with GRIDGO" />
        )}
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary" numberOfLines={2}>
            {priced ? `${isAskPriceOrder(order) ? "Price" : "New price"} from ${shop.name}` : `${sentenceStart(shop.name)} wants to discuss the price`}
          </Text>
          <Text className="text-body text-text-secondary">
            {priced ? "Agree or disagree in the chat." : "Chat with the shop about your print."}
          </Text>
        </View>
      </View>
      <View className="flex-row gap-2">
        <RotateCw size={16} color={colors.brand} strokeWidth={2} aria-hidden />
        <Text className="min-w-0 flex-1 text-caption text-text-secondary">{`${noDealInTimeLine(product, isAskPriceOrder(order))} Nothing is charged.`}</Text>
      </View>
      <PrimaryButton label={priced ? "See the new price" : "Open chat"} onPress={openChat} />
      <ErrorLine text={action.error} />
      <Pressable onPress={() => setAsking(true)} accessibilityRole="button" className="min-h-11 items-center justify-center">
        <Text className="text-body font-medium text-text-primary underline">Cancel request</Text>
      </Pressable>
      <CancelDialog
        open={asking}
        busy={action.busy === "cancel"}
        onClose={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          void action.run("cancel", () => api.cancelExpressRequest(order.id));
        }}
      />
    </>
  );
}

/** Under the no-deal sheet: what it is about, in case the sheet is behind a dialog or loading. */
function NoDealPanel({ order, shop }: PanelProps) {
  const ask = isAskPriceOrder(order);
  return (
    <View className="gap-1 pb-2">
      <Text className="text-h3 font-bold text-text-primary">{ask ? askNoDealTitle(shop.name, priceDiscussionOf(order)) : `No deal with ${shop.name}`}</Text>
      <Text className="text-body text-text-secondary">{order.expressOrder?.fileReplacement?.refund?.status === "paid" ? "Your refund is complete. Choose another printer." : ask ? askNoDealLine(shop.name, priceDiscussionOf(order)) : "Choose where your order goes. Nothing is charged."}</Text>
    </View>
  );
}

/** No deal, and the next shop is the client's pick on the map (Plans and A3 always; 14BC3220). */
function NoDealMapPanel({ order, shop, context, onResult }: PanelProps) {
  const map = useNoDealMap(order, true, context?.place ?? null);
  const action = useRequestAction(onResult);
  const [asking, setAsking] = useState(false);
  const ask = isAskPriceOrder(order);
  return (
    <>
      <View className="gap-1">
        <Text className="text-h3 font-bold text-text-primary">{ask ? askNoDealTitle(shop.name, priceDiscussionOf(order)) : `No deal with ${shop.name}`}</Text>
        <Text className="text-body text-text-secondary">
          {ask && order.expressOrder?.fileReplacement?.refund?.status !== "paid"
            ? `${askNoDealLine(shop.name, priceDiscussionOf(order))} Pick another shop on the map.`
            : `Pick another shop on the map. ${shop.name} is hidden for this order. ${order.expressOrder?.fileReplacement?.refund?.status === "paid" ? "Your refund is complete." : "Nothing is charged."}`}
        </Text>
      </View>
      <PrimaryButton label={map.busy ? "Opening the map…" : "Find a shop"} onPress={() => void map.open()} busy={map.busy} />
      <ErrorLine text={map.error ?? action.error} />
      <Pressable onPress={() => setAsking(true)} accessibilityRole="button" className="min-h-11 items-center justify-center">
        <Text className="text-body font-medium text-text-primary underline">Cancel request</Text>
      </Pressable>
      <CancelDialog
        open={asking}
        busy={action.busy === "cancel"}
        onClose={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          void action.run("cancel", () => api.cancelExpressRequest(order.id));
        }}
      />
    </>
  );
}

/** For tests only. */
export function resetOpenedDiscussionChats(): void {
  chatsOpened.clear();
}

function ReroutedPanel({ order, previous, now, shop, context, onResult }: PanelProps) {
  const colors = useThemeColors();
  const router = useRouter();
  const express = order.expressOrder as api.ExpressOrder;
  const known = useExpressShops((state) => state.shops);
  const resent = previous?.expressOrder?.fileReplacement?.latest?.shopAnswer === "resent"
    || (!!previous && previous.supplierId === order.supplierId && (express.fileReplacement?.changesLeft ?? 2) < 2);
  const before = previous ? shopOf(previous.supplierId, context, known).name : "The first shop";
  const action = useRequestAction(onResult);
  const mine = usePickMyself(order, context);
  const [asking, setAsking] = useState(false);
  const facts = shopFactsLine({
    zone: shop.card?.zone?.label ?? null,
    rating: shop.card?.rating ?? null,
    extra: priceAgainst(order.totalMinor ?? 0, previous?.totalMinor ?? null),
  });
  return (
    <>
      <View className="flex-row gap-2 rounded-card px-3 py-2.5" style={{ backgroundColor: `${resent ? colors.info : colors.warning}26` }} accessibilityLiveRegion="polite">
        <AlertCircle size={18} color={resent ? colors.info : colors.warning} strokeWidth={2} aria-hidden />
        <Text className="min-w-0 flex-1 text-body text-text-primary">{resent ? "Your replacement was sent to the same shop." : refusalLine(before, refusalOf(previous?.expressOrder))}</Text>
      </View>
      <View className="flex-row items-center gap-4">
        <CountdownRing
          label={clockLabel(express.acceptBy, now) ?? "0:00"}
          fraction={clockFraction(express.acceptBy, express.acceptWindowSeconds ?? 60, now)}
        />
        <View className="min-w-0 flex-1">
          <Text className="text-caption font-bold uppercase text-brand">
            {resent ? "Replacement file" : nextInSortLabel(context?.sort)} · {shopOfRound(express)}
          </Text>
          <Text className="text-h3 font-bold text-text-primary" numberOfLines={2}>
            Asking {shop.name}
          </Text>
          {facts ? <Text className="text-body text-text-secondary">{facts}</Text> : null}
        </View>
      </View>
      <View
        className="flex-row items-center justify-between gap-3 rounded-card bg-surface-variant px-4 py-3"
        accessible
        accessibilityLabel="Try up to 3 shops, then ask me. Always on."
      >
        <Text className="min-w-0 flex-1 text-body text-text-primary">Try up to 3 shops, then ask me</Text>
        <View className="h-7 w-12 justify-center rounded-pill bg-action-yellow px-1">
          <View className="h-5 w-5 self-end rounded-pill bg-accent" />
        </View>
      </View>
      <ErrorLine text={action.error ?? mine.error} />
      <View className="flex-row gap-2">
        <SecondaryButton label={mine.busy ? "Opening…" : "Pick a shop myself"} onPress={() => void mine.pick()} disabled={mine.busy} />
        {/* A paid request is not cancelled here: GRIDGO refuses it (409 express_cancel_unavailable). */}
        {paymentConfirmed(order) ? (
          <SecondaryButton label="Message GRIDGO" onPress={() => router.push("/chat")} />
        ) : (
          <SecondaryButton label="Cancel" onPress={() => setAsking(true)} />
        )}
      </View>
      <CancelDialog
        open={asking}
        busy={action.busy === "cancel"}
        onClose={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          void action.run("cancel", () => api.cancelExpressRequest(order.id));
        }}
      />
    </>
  );
}

function PriceCheckPanel({ order, previous, shop, context, onResult }: PanelProps) {
  const colors = useThemeColors();
  const express = order.expressOrder as api.ExpressOrder;
  const candidate = express.reroute?.candidate ?? null;
  const known = useExpressShops((state) => state.shops);
  const action = useRequestAction(onResult);
  const mine = usePickMyself(order, context);
  const [asking, setAsking] = useState(false);
  if (!candidate) return null;
  const pages = express.money?.printedPages ?? 0;
  const outcome = refusalOf(express);
  const refused = refusedShopsLine([
    { name: shop.name, outcome },
    ...(previous ? [{ name: shopOf(previous.supplierId, context, known).name, outcome: refusalOf(previous.expressOrder) }] : []),
  ]);
  const refusedWord = outcome === "timed_out" ? "No answer" : "Declined";
  const oldUnit = express.money ? perPageMinor(express.money.printingMinor, pages) : null;
  const newUnit = perPageMinor(candidate.printingMinor, pages);
  const rows = candidateRows(candidate, {
    pages,
    showFee: expressShowsServiceFee(candidate.gridgoFeeMinor),
  });
  const candidateFacts = [nextInSortLabel(context?.sort), metresLine(candidate.distanceMeters)].filter(Boolean).join(" · ");
  const words = priceCheckWords(candidate, refused);
  return (
    <>
      <View className="flex-row items-start gap-3">
        <TitleMark tone="warning">
          <Text className="text-h3 font-bold" style={{ color: colors.warning }}>
            !
          </Text>
        </TitleMark>
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary">{words.title}</Text>
          <Text className="text-body text-text-secondary">{words.line}</Text>
        </View>
      </View>
      <View className="flex-row items-center justify-between gap-3 rounded-card border border-outline px-4 py-2.5" accessible accessibilityLabel={`${shop.name}, ${refusedWord.toLowerCase()}`}>
        <View className="min-w-0 flex-1">
          <Text className="text-body font-bold text-text-muted line-through" numberOfLines={1}>
            {shop.name}
          </Text>
          <Text className="text-caption text-text-muted">
            {[refusedWord, metresLine(shop.card?.distanceMeters)].filter(Boolean).join(" · ")}
          </Text>
        </View>
        {oldUnit != null ? <Text className="text-body-lg font-bold text-text-muted line-through">{shortPesos(oldUnit)}/page</Text> : null}
      </View>
      <View className="flex-row items-center justify-between gap-3 rounded-card border-2 border-action-yellow px-4 py-2.5" accessible accessibilityLabel={`${candidate.name}, ${candidateFacts}`}>
        <View className="min-w-0 flex-1">
          <Text className="text-body font-bold text-text-primary" numberOfLines={1}>
            {candidate.name}
          </Text>
          <Text className="text-caption text-text-secondary">{candidateFacts}</Text>
        </View>
        {newUnit != null ? <Text className="text-body-lg font-bold text-text-primary">{shortPesos(newUnit)}/page</Text> : null}
      </View>
      <MoneyBox rows={rows} />
      <ErrorLine text={action.error ?? mine.error} />
      <PrimaryButton
        label={action.busy === "accept" ? "Sending…" : `Send to ${candidate.name} · ${shortPesos(candidate.totalMinor)}`}
        busy={action.busy === "accept"}
        onPress={() =>
          void action.run("accept", () => api.rerouteExpress(order.id, { action: "accept", expectedTotalMinor: candidate.totalMinor }))
        }
      />
      <View className="flex-row">
        <SecondaryButton label={mine.busy ? "Opening…" : "Pick another shop on the map"} onPress={() => void mine.pick()} disabled={mine.busy} />
      </View>
      {paymentConfirmed(order) ? (
        <MessageGridgoLink />
      ) : (
        <Pressable
          onPress={() => setAsking(true)}
          disabled={Boolean(action.busy)}
          accessibilityRole="button"
          accessibilityState={{ disabled: Boolean(action.busy) }}
          className="min-h-11 items-center justify-center"
        >
          <Text className="text-body font-medium text-text-primary underline">Cancel request</Text>
        </Pressable>
      )}
      {words.automaticNote ? (
        <Text className="text-center text-caption text-text-secondary">Same price or cheaper? We send it on our own, no tap needed.</Text>
      ) : null}
      <CancelDialog
        open={asking}
        busy={action.busy === "cancel"}
        onClose={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          void action.run("cancel", () => api.cancelExpressRequest(order.id));
        }}
      />
    </>
  );
}

function ExhaustedPanel({ order, context, onResult }: PanelProps) {
  const colors = useThemeColors();
  const express = order.expressOrder as api.ExpressOrder;
  const away = express.reroute?.searchAway ?? null;
  const awayOpen = away?.available === true;
  const delivery = order.fulfillmentMode === "delivery";
  const [choice, setChoice] = useState<"search_away" | "keep_trying">(awayOpen ? "search_away" : "keep_trying");
  const [asking, setAsking] = useState(false);
  const action = useRequestAction(onResult);
  const mine = usePickMyself(order, context);
  const fee = order.deliveryFeeMinor ?? express.money?.deliveryFeeMinor ?? null;
  const awayLine = delivery && fee != null && away?.deliveryFeeMinor != null
    ? `More open shops farther away · delivery ${shortPesos(fee)} → ${shortPesos(away.deliveryFeeMinor)}`
    : "More open shops farther away · same printing price";
  const keepLine = delivery && fee != null ? `Delivery stays ${shortPesos(fee)} · we retry 5 min` : "We retry for 5 min and notify you";
  const primary = choice === "search_away"
    ? delivery && away?.deliveryFeeMinor != null
      ? `Search Away · ${shortPesos(away.deliveryFeeMinor)} delivery`
      : "Search Away shops"
    : "Keep trying Nearby";
  return (
    <>
      <View className="flex-row items-center gap-3">
        <TitleMark tone="plain">
          <Radio size={22} color={colors.brand} strokeWidth={2} aria-hidden />
        </TitleMark>
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary">No Nearby shop took it</Text>
          <Text className="text-body text-text-secondary">{exhaustedLine(express)}</Text>
        </View>
      </View>
      <View className="gap-2" accessibilityRole="radiogroup">
        {awayOpen ? (
          <OptionCard selected={choice === "search_away"} title="Search Away shops too" line={awayLine} onPress={() => setChoice("search_away")} />
        ) : null}
        <OptionCard selected={choice === "keep_trying"} title="Keep trying Nearby" line={keepLine} onPress={() => setChoice("keep_trying")} />
      </View>
      <ErrorLine text={action.error ?? mine.error} />
      <PrimaryButton
        label={action.busy === choice ? "Sending…" : primary}
        busy={action.busy === choice}
        onPress={() => void action.run(choice, () => api.rerouteExpress(order.id, { action: choice }))}
      />
      <View className="flex-row gap-2">
        <SecondaryButton label={mine.busy ? "Opening…" : "Pick a shop myself"} onPress={() => void mine.pick()} disabled={mine.busy} />
        <SecondaryButton label="Cancel" onPress={() => setAsking(true)} />
      </View>
      <CancelDialog
        open={asking}
        busy={action.busy === "cancel"}
        onClose={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          void action.run("cancel", () => api.cancelExpressRequest(order.id));
        }}
      />
    </>
  );
}

function OptionCard({ selected, title, line, onPress }: { selected: boolean; title: string; line: string; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      className={
        selected
          ? "min-h-14 flex-row items-center gap-3 rounded-card border-2 border-action-yellow px-4 py-2.5"
          : "min-h-14 flex-row items-center gap-3 rounded-card border border-outline px-4 py-2.5"
      }
    >
      <View className="min-w-0 flex-1">
        <Text className="text-body-lg font-bold text-text-primary">{title}</Text>
        <Text className="text-body text-text-secondary">{line}</Text>
      </View>
      {selected ? (
        <View className="h-7 w-7 items-center justify-center rounded-pill bg-action-yellow">
          <Check size={16} color={colors.actionYellowOn} strokeWidth={3} aria-hidden />
        </View>
      ) : (
        <View className="h-7 w-7 rounded-pill border-2 border-outline" />
      )}
    </Pressable>
  );
}

function RetryingPanel({ order, now, context, onResult }: PanelProps) {
  const express = order.expressOrder as api.ExpressOrder;
  const until = express.reroute?.retryUntil ?? null;
  const [asking, setAsking] = useState(false);
  const action = useRequestAction(onResult);
  const mine = usePickMyself(order, context);
  return (
    <>
      <View className="flex-row items-center gap-4">
        <CountdownRing label={clockLabel(until, now) ?? "0:00"} fraction={clockFraction(until, 300, now)} />
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary">Keep trying Nearby</Text>
          <Text className="text-body text-text-secondary">We retry for 5 min and notify you. Nothing was charged.</Text>
        </View>
      </View>
      <ErrorLine text={action.error ?? mine.error} />
      <View className="flex-row gap-2">
        <SecondaryButton label={mine.busy ? "Opening…" : "Pick a shop myself"} onPress={() => void mine.pick()} disabled={mine.busy} />
        <SecondaryButton label="Cancel" onPress={() => setAsking(true)} />
      </View>
      <CancelDialog
        open={asking}
        busy={action.busy === "cancel"}
        onClose={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          void action.run("cancel", () => api.cancelExpressRequest(order.id));
        }}
      />
    </>
  );
}

/** "Ready in ~10 min · pick up at the counter". */
function readyLine(order: api.Order, shop: ShopFacts, now: number): string {
  const ready = readyInLine(orderReadyAt(order) ?? shop.card?.readyAt ?? null, now);
  const how = order.expressOrder?.priceMode !== "fixed" && order.expressOrder?.shopExtras?.applied && order.expressOrder.shopExtras.items.length
    ? "total updated with your extra"
    : order.fulfillmentMode === "delivery" ? "a rider brings it" : shop.home ? "pick up at the pickup point" : "pick up at the counter";
  return ready ? `${ready} · ${how}` : how[0].toUpperCase() + how.slice(1);
}

function PayClock({ payBy, now, lead, tail }: { payBy: string | null; now: number; lead: string; tail: string }) {
  const clock = clockLabel(payBy, now);
  if (!clock) return null;
  if (clock === CLOCK_CHECKING) return <PayTimeChecking centred />;
  return (
    <Text className="text-center text-caption text-text-secondary" accessibilityLiveRegion="polite">
      {lead} <Text className="font-bold text-brand">{clock}</Text> {tail}
    </Text>
  );
}

function payByOf(express: api.ExpressOrder): string | null {
  return express.payBy ?? express.payment?.options?.payBy ?? null;
}

function useMoneyRows(order: api.Order, home: boolean) {
  const money = order.expressOrder?.money;
  if (!money) return [];
  return moneyRows(money, {
    showFee: expressShowsServiceFee(money.gridgoFeeMinor),
    delivery: order.fulfillmentMode === "delivery",
    home,
    extras: order.expressOrder?.priceMode === "fixed" ? null : order.expressOrder?.shopExtras ?? null,
  });
}

function useReplacementRule(order: api.Order) {
  const settings = usePlatformSettings((state) => state.settings);
  const required = needsReplacementAcknowledgement(settings, order);
  const [checked, setChecked] = useState(false);
  return {
    disabled: required && !checked,
    body: required && checked ? { fileReplacementAcknowledged: true } : {},
    field: required ? <CheckboxRow label={replacementRule} checked={checked} onChange={setChecked} /> : null,
  };
}

function CashPanel({ order, now, shop, method, onMethod, onResult, onRead }: PanelProps) {
  const rule = useReplacementRule(order);
  const colors = useThemeColors();
  const express = order.expressOrder as api.ExpressOrder;
  const options = express.payment?.options ?? null;
  const { cash, qr } = payChoices(options?.methods);
  // The pay stage draws AmountChecking when GRIDGO sends no figure.
  const amount = options?.amountMinor as number;
  const rows = useMoneyRows(order, false);
  const action = useRequestAction(onResult, () => onRead?.());
  const minimumApplied = express.money?.feeRule?.applied === "minimum" && order.fulfillmentMode !== "delivery";
  // Cash refused because the shop changed the price since the client confirmed it (gridgo-api#570).
  const movedFrom = useExpressPayStart((state) => state.moved[order.id]);
  // A QR shown for this payment, here or on an earlier visit: the transfer may already be made (review of #558).
  const userId = usePickerResume((state) => state.owner);
  const attemptKey = receiptAttemptKey(userId, order.id, null);
  const qrShown = useQrShown((state) => state.shown[attemptKey] != null && !state.cashChosen[attemptKey]);
  // The saved record must be back before cash can be confirmed: it decides whether to ask first.
  const hydrated = useQrShown((state) => state.hydrated);
  // "Pay cash instead" answers this confirmation only: leaving the cash panel drops it.
  useEffect(() => () => useQrShown.getState().dropCash(attemptKey), [attemptKey]);
  const asking = useExpressPayStart((state) => state.asking[order.id] === "confirm");
  const confirmCash = () => {
    useExpressPayStart.getState().clearMoved(order.id);
    return api
      .payExpress(order.id, { method: "cash_at_pickup", ...rule.body, expectedAmountMinor: amount })
      .then((result) => {
        useQrShown.getState().settle(attemptKey);
        return result;
      })
      .catch((failure: unknown) => {
        if (apiErrorCode(failure) === "express_price_changed") {
          useExpressPayStart.getState().markMoved(order.id, amount);
          onRead?.();
        }
        throw failure;
      });
  };
  return (
    <>
      <View className="flex-row items-center gap-3">
        <TitleMark tone="success">
          <Check size={24} color={colors.surface} strokeWidth={3} aria-hidden />
        </TitleMark>
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary" numberOfLines={2}>
            {shop.name} accepted
          </Text>
          <Text className="text-body text-text-secondary">{readyLine(order, shop, now)}</Text>
        </View>
      </View>
      <LoweredLine order={order} />
      {movedFrom != null && movedFrom !== amount ? <PriceChangedNotice amount={amount} /> : null}
      <MoneyBox rows={rows} />
      {minimumApplied ? (
        <View className="flex-row items-center gap-1.5">
          <Check size={14} color={colors.success} strokeWidth={2.5} aria-hidden />
          <Text className="text-caption text-success">No minimum order for pick up</Text>
        </View>
      ) : null}
      <View className="flex-row gap-2" accessibilityRole="radiogroup">
        <MethodTile
          label={cash.available ? "Cash at pickup" : "Cash"}
          line={cash.available ? null : cash.reason}
          selected={method === "cash_at_pickup"}
          available={cash.available}
          onPress={() => onMethod("cash_at_pickup")}
        />
        {qr.available ? (
          <MethodTile label="QR Ph" line={null} selected={method === "qr_ph"} available onPress={() => onMethod("qr_ph")} />
        ) : null}
      </View>
      {rule.field}
      <ErrorLine text={movedFrom != null && movedFrom !== amount ? null : action.error} />
      {hydrated ? null : <SavedPayLoading />}
      <PrimaryButton
        label={action.busy ? "Confirming…" : `Confirm · pay ${shortPesos(amount)} at pickup`}
        busy={Boolean(action.busy)}
        disabled={!cash.available || rule.disabled || !hydrated}
        onPress={() => (qrShown ? useExpressPayStart.getState().ask(order.id, "confirm") : void action.run("cash", confirmCash))}
      />
      <CashAfterQrDialog
        visible={asking}
        onReceipt={() => {
          useExpressPayStart.getState().ask(order.id, null);
          onMethod("qr_ph");
        }}
        onClose={() => useExpressPayStart.getState().ask(order.id, null)}
        onCash={() => {
          useExpressPayStart.getState().ask(order.id, null);
          useQrShown.getState().chooseCash(attemptKey);
          void action.run("cash", confirmCash);
        }}
      />
      <PayClock payBy={payByOf(express)} now={now} lead="Confirm within" tail="to keep your slot in line." />
    </>
  );
}

/** "Shop lowered the price · New total ₱29.00", while the price in force is a shop's lower one. */
function LoweredLine({ order }: { order: api.Order }) {
  const colors = useThemeColors();
  const lowered = latestLowered(priceChangesOf(order));
  if (!lowered) return null;
  return (
    <View className="flex-row items-center gap-1.5" accessible testID="price-lowered-line">
      <Check size={16} color={colors.success} strokeWidth={2.5} aria-hidden />
      <Text className="min-w-0 flex-1 text-body font-bold text-text-primary">{loweredTotalLine(lowered)}</Text>
    </View>
  );
}

/** The amount moved since the client last saw it: said in plain words before anything is paid. */
function PriceChangedNotice({ amount }: { amount: number }) {
  const colors = useThemeColors();
  return (
    <View className="flex-row gap-2 rounded-card bg-surface-variant px-3 py-2.5" accessible accessibilityRole="alert" testID="price-changed-notice">
      <Info size={18} color={colors.info} strokeWidth={2} aria-hidden />
      <Text className="min-w-0 flex-1 text-body font-bold text-text-primary">{priceChangedLine(amount)}</Text>
    </View>
  );
}

/** Whether the app is in front: a backgrounded phone never starts paying. */
function useAppActive(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const subscription = AppState.addEventListener("change", notify);
      return () => subscription.remove();
    },
    () => AppState.currentState !== "background",
  );
}

/**
 * The client starts paying before the QR is shown (gridgo-api#570): GRIDGO
 * holds the amount from here, and its answer is the amount to pay. Asked once
 * per order, and only from a Pay screen the client is looking at: a screen
 * under the chat or a phone in a pocket never starts it. An older GRIDGO's
 * answer is asked again once a read shows a price history or a hold.
 */
function usePayHold(
  order: api.Order,
  when: { enabled: boolean; focused: boolean; explicit: boolean; seenMinor: number | null },
  onResult: (result: api.ExpressActionResult) => void,
) {
  const entry = useExpressPayStart((state) => state.entries[order.id]);
  // The client's own tap into QR (the QR tile, the home printer's Pay, Show QR), noted until it starts.
  const tapped = useExpressPayStart((state) => state.entered[order.id] != null);
  const active = useAppActive();
  const held = heldAmountMinor(order) != null;
  const evidence = held || priceChangesOf(order).length > 0;
  // Never by mounting: only a QR the client asked to see, or a hold GRIDGO already has (no call then).
  const asked = when.explicit || tapped || held;
  const needsStart = when.enabled && when.focused && active && ((!entry && asked) || (entry?.phase === "legacy" && evidence));
  const latest = useRef({ order, seen: when.seenMinor });
  const adopt = useRef(onResult);
  useEffect(() => {
    latest.current = { order, seen: when.seenMinor };
    adopt.current = onResult;
  });
  const start = () =>
    void useExpressPayStart
      .getState()
      .start(latest.current.order, latest.current.seen)
      .then((result) => result && adopt.current(result));
  useEffect(() => {
    if (needsStart) start();
  }, [needsStart, order.id]);
  const retry = () => {
    useExpressPayStart.getState().clear(order.id);
    start();
  };
  return { entry, retry, asked };
}

/** Asked before cash once a QR was shown for this payment: the transfer may already be made. */
function CashAfterQrDialog({ visible, onReceipt, onCash, onClose }: { visible: boolean; onReceipt: () => void; onCash: () => void; onClose: () => void }) {
  return (
    <ConfirmDialog
      visible={visible}
      question={CASH_AFTER_QR.question}
      body={CASH_AFTER_QR.body}
      confirmLabel={CASH_AFTER_QR.send}
      cancelLabel={CASH_AFTER_QR.cash}
      onConfirm={onReceipt}
      onDismiss={onClose}
      onCancel={onCash}
    />
  );
}

function MethodTile({
  label,
  line,
  selected,
  available,
  onPress,
}: {
  label: string;
  line: string | null;
  selected: boolean;
  available: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!available}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled: !available }}
      accessibilityLabel={line ? `${label}. ${line}` : label}
      className={
        !available
          ? "min-h-14 flex-1 items-center justify-center rounded-card border border-dashed border-outline px-3 py-2"
          : selected
            ? "min-h-14 flex-1 items-center justify-center rounded-card border-2 border-action-yellow bg-surface-variant px-3 py-2"
            : "min-h-14 flex-1 items-center justify-center rounded-card border border-outline px-3 py-2"
      }
    >
      <Text className={available ? "text-button text-text-primary" : "text-button text-text-muted line-through"}>{label}</Text>
      {line ? <Text className="text-caption text-text-muted">{line}</Text> : null}
    </Pressable>
  );
}

/** Cash at pickup | QR Ph, as one switch on the QR screen. */
function MethodSwitch({ method, cashOpen, onMethod }: { method: "cash_at_pickup" | "qr_ph" | null; cashOpen: boolean; onMethod: (method: "cash_at_pickup" | "qr_ph") => void }) {
  if (!cashOpen) return null;
  return (
    <View className="flex-row rounded-card bg-surface-variant p-1" accessibilityRole="tablist">
      {(["cash_at_pickup", "qr_ph"] as const).map((value) => {
        const on = method === value;
        return (
          <Pressable
            key={value}
            onPress={() => onMethod(value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            className={on ? "min-h-11 flex-1 items-center justify-center rounded-field bg-accent" : "min-h-11 flex-1 items-center justify-center rounded-field"}
          >
            <Text className={on ? "text-button text-accent-on" : "text-body text-text-secondary"}>
              {value === "qr_ph" ? "QR Ph" : "Cash at pickup"}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The saved amounts are still being read from the phone, or the read failed.
 * Either way nothing is paid yet: a failed read offers Try again, which reads
 * the phone's copy once more (review of #558).
 */
function SavedPayLoading() {
  const failed = useQrShown((state) => state.readFailed);
  if (failed) {
    return (
      <>
        <ErrorLine text={SAVED_PAY_READ_FAILED} />
        <SecondaryButton label="Try again" onPress={() => useQrShown.getState().reread()} />
      </>
    );
  }
  return (
    <View className="gap-2" accessibilityRole="progressbar" accessibilityLabel={PAY_STARTING} testID="pay-starting">
      <View className="h-32 rounded-card bg-surface-variant" />
    </View>
  );
}

/**
 * QR Ph while payments are checked by hand: GRIDGO's QR and the amount, Save
 * QR, then the receipt with its reference read off the screenshot.
 */
function QrPanel({ order, now, shop, home, method, onMethod, onResult, onRead, focused, openReceipt }: PanelProps) {
  const rule = useReplacementRule(order);
  const colors = useThemeColors();
  const express = order.expressOrder as api.ExpressOrder;
  const options = express.payment?.options ?? null;
  const { cash } = payChoices(options?.methods);
  const qrOption = options?.methods.find((row) => row.method === "qr_ph");
  // The pay stage draws AmountChecking when GRIDGO sends no figure.
  const offeredAmount = options?.amountMinor as number;
  const simulated = order.payments?.initial?.simulated === true;
  // GRIDGO rejected the last receipt and reopened the window for a new one (gridgo-api#573).
  const rejection = receiptRejection(order, now);
  const resend = rejection?.mode === "checked" && rejection.status === "send" ? rejection : null;
  const router = useRouter();
  const userId = usePickerResume((state) => state.owner);
  const settings = usePlatformSettings((state) => state.settings);
  // GRIDGO's switch (gridgo-api#570). Only an explicit false is the switched-off flow: the QR shows
  // as it always did and nothing is started. Not read yet, or a settings object without it: on.
  const holds = settings?.expressPriceLoweringEnabled !== false;
  // What the client was shown for this payment, saved on the phone (review of #558). Nothing is
  // offered until it is back from storage.
  const hydrated = useQrShown((state) => state.hydrated);
  const attemptKey = receiptAttemptKey(userId, order.id, resend?.rejectedAt ?? null);
  const draftKey = receiptDraftKey(userId, order.id);
  const recorded = useQrShown((state) => state.shown[attemptKey]) ?? null;
  const proofFileId = useAcceptFirstPayment((state) => {
    const proof = draftOf(state, draftKey, "proof");
    return proof.phase === "stored" ? proof.fileId : null;
  });
  const proofAt = useQrShown((state) => proofAmountFor(state.proofs, draftKey, proofFileId));
  const seen = recorded ?? proofAt;
  // Starting to pay holds the price before the QR shows (gridgo-api#570). Only the client's own tap
  // asks: a QR shown on an earlier visit is not a request for a new hold.
  const pay = usePayHold(order, { enabled: holds && hydrated, focused: focused !== false, explicit: openReceipt === true, seenMinor: seen }, onResult);
  const entry = holds ? pay.entry : undefined;
  const failed = entry?.phase === "refused" || entry?.phase === "failed";
  const ready = !holds || ((entry?.phase === "held" || entry?.phase === "legacy") && entry.payMinor != null);
  const payMinor = holds ? (entry?.payMinor ?? null) : offeredAmount;
  // Lowering on, and the client has not asked for the QR yet: the amount and one button.
  const waitsForTap = holds && !entry && !pay.asked;
  // The amount due as the newest read has it: GRIDGO's hold, or without one the order's figure.
  const due = !holds || waitsForTap || entry?.phase === "legacy" ? offeredAmount : (heldAmountMinor(order) ?? payMinor);
  // A QR's amount is fixed for that QR and its receipt: any other amount hides it until the client is told.
  const earlier = [recorded, proofAt].find((value) => value != null && value !== due) ?? null;
  const changed = due != null && ((waitsForTap && earlier != null) || (ready && !waitsForTap && (!(entry?.accepted ?? true) || due !== payMinor || earlier != null)));
  const amount = hydrated && ready && !changed ? payMinor : null;
  // 7AF18935: the same breakdown as cash, from the order's price snapshot, only while
  // it is the snapshot of the amount this QR asks for (a held or changed price is not).
  const shownMinor = changed ? null : waitsForTap ? offeredAmount : amount;
  const allRows = useMoneyRows(order, home === true);
  const rows = shownMinor != null && express.money?.totalMinor === shownMinor ? allRows : [];
  useEffect(() => {
    if (amount == null || simulated) return;
    if (recorded == null) useQrShown.getState().record(attemptKey, amount);
    // A QR on screen again: an earlier "Pay cash instead" no longer answers the question.
    useQrShown.getState().dropCash(attemptKey);
  }, [amount, recorded, attemptKey, simulated]);
  const asking = useExpressPayStart((state) => state.asking[order.id] === "switch");
  // Cash after a QR was on screen: the transfer may already be made (review of #558, finding 4).
  const chooseMethod = (value: "cash_at_pickup" | "qr_ph") => {
    if (value === "cash_at_pickup" && useQrShown.getState().shown[attemptKey] != null && !useQrShown.getState().cashChosen[attemptKey]) {
      useExpressPayStart.getState().ask(order.id, "switch");
      return;
    }
    onMethod(value);
  };
  const continueWith = (next: number) => {
    // The earlier proof belongs to the earlier amount: it is never sent against this one.
    if (earlier != null) {
      useAcceptFirstPayment.getState().forget(draftKey);
      useQrShown.getState().forgetProof(draftKey);
      useQrShown.getState().record(attemptKey, next);
    }
    useExpressPayStart.getState().accept(order.id, next);
    // Before any hold, Continue is the client's tap to show the QR.
    if (waitsForTap) useExpressPayStart.getState().prepare(order.id, next);
  };
  return (
    <>
      <View className="flex-row items-center gap-3">
        {resend ? (
          <View className="h-8 w-8 items-center justify-center rounded-pill" style={{ backgroundColor: `${colors.error}26` }}>
            <AlertCircle size={16} color={colors.error} strokeWidth={2.5} aria-hidden />
          </View>
        ) : (
          <View className="h-8 w-8 items-center justify-center rounded-pill bg-success">
            <Check size={16} color={colors.surface} strokeWidth={3} aria-hidden />
          </View>
        )}
        {/* The countdown sits beside the shop's name while both fit and drops under it when they
            do not: at large text the name had to end "Fixtur…" (dev-client-layout-20261218). */}
        <View className="min-w-0 flex-1 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
          <Text className="shrink text-body-lg font-bold text-text-primary">
            {resend ? "Send a new receipt" : home ? "Home printer accepted" : `${shop.name} accepted`}
          </Text>
          <PayWithin payBy={payByOf(express)} now={now} lead={resend ? "Send within" : "Pay within"} />
        </View>
      </View>
      {resend ? <ResendIntro rejection={resend} /> : <LoweredLine order={order} />}
      {home || simulated || resend ? null : <MethodSwitch method={method} cashOpen={cash.available} onMethod={chooseMethod} />}
      {rows.length ? <MoneyBox rows={rows} /> : null}
      <CashAfterQrDialog
        visible={asking}
        onReceipt={() => useExpressPayStart.getState().ask(order.id, null)}
        onClose={() => useExpressPayStart.getState().ask(order.id, null)}
        onCash={() => {
          useExpressPayStart.getState().ask(order.id, null);
          useQrShown.getState().chooseCash(attemptKey);
          onMethod("cash_at_pickup");
        }}
      />
      {!hydrated ? (
        <SavedPayLoading />
      ) : waitsForTap && !changed ? (
        <PrimaryButton
          label={`Show QR to pay ${shortPesos(offeredAmount)}`}
          onPress={() => useExpressPayStart.getState().prepare(order.id, offeredAmount)}
        />
      ) : changed ? (
        <>
          <PriceChangedNotice amount={due} />
          {earlier != null ? (
            <>
              <Text className="text-body text-text-primary">{alreadyPaidLine(earlier)}</Text>
              <SecondaryButton label="Message GRIDGO" onPress={() => router.push("/chat")} />
            </>
          ) : null}
          <PrimaryButton label={`Continue · pay ${shortPesos(due)}`} onPress={() => continueWith(due)} />
        </>
      ) : amount == null ? (
        failed ? (
          <>
            <ErrorLine text={entry.phase === "refused" ? entry.line : PAY_START_FAILED} />
            <SecondaryButton
              label="Try again"
              onPress={() => {
                onRead?.();
                pay.retry();
              }}
            />
          </>
        ) : (
          <View className="gap-2" accessibilityRole="progressbar" accessibilityLabel={PAY_STARTING} testID="pay-starting">
            <View className="h-32 rounded-card bg-surface-variant" />
            <Text className="text-center text-caption text-text-secondary">{`${PAY_STARTING}…`}</Text>
          </View>
        )
      ) : (
      <ReceiptForm
        order={order}
        amount={amount as number}
        payBy={payByOf(express)}
        rejection={resend}
        onResult={onResult}
        onRead={onRead}
        canSend={qrOption?.available === true}
        rule={rule}
        beforeSend={() => qrTerms.set(order.id, { instantMaxMinor: qrOption?.instantMaxMinor, reviewHours: qrOption?.reviewHours })}
        footer={simulated ? null : qrReleaseLine(qrOption, amount)}
      />
      )}
    </>
  );
}

/** What Operations said about the rejected receipt. */
function RejectionNote({ rejection }: { rejection: ReceiptRejection }) {
  const colors = useThemeColors();
  return (
    <View className="flex-row gap-2 rounded-card px-3 py-2.5" style={{ backgroundColor: `${colors.error}1A` }} accessible accessibilityRole="alert">
      <CircleAlert size={18} color={colors.error} strokeWidth={2} aria-hidden />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-body font-bold text-text-primary">{RECEIPT_NOT_CONFIRMED}</Text>
        <Text className="text-body text-text-primary">{rejectionReasonLine(rejection)}</Text>
      </View>
    </View>
  );
}

/** The rejection, then, directly above the form, that a client who already paid does not pay twice. */
function ResendIntro({ rejection, wait }: { rejection: ReceiptRejection; wait?: string | null }) {
  return (
    <>
      <RejectionNote rejection={rejection} />
      {wait ? <Text className="text-body text-text-secondary">{wait}</Text> : null}
      <Text className="text-body font-medium text-text-primary">{ALREADY_PAID_LINE}</Text>
    </>
  );
}

type ReplacementRule = ReturnType<typeof useReplacementRule>;

/**
 * GRIDGO's QR and the amount, Save QR, then the receipt with its reference
 * read off the screenshot, and Send. The Pay panel and a new receipt after a
 * rejection share it, so both post the same thing to Express Pay.
 *
 * A send belongs to the account, the order and the rejection it answers
 * (`store/expressReceipt.ts`): another mounted form cannot send it again, and
 * after an answer that never came nothing is sent until the order is read.
 */
function ReceiptForm({
  order,
  amount,
  payBy,
  rejection = null,
  onResult,
  onRead,
  canSend = true,
  rule,
  beforeSend,
  footer = null,
  sendLabel = "Send receipt",
}: {
  order: api.Order;
  /** GRIDGO's own figure for this payment. */
  amount: number;
  payBy: string | null;
  /** The rejection this receipt answers; null on a first payment. */
  rejection?: ReceiptRejection | null;
  onResult: (result: api.ExpressActionResult) => void;
  onRead?: () => void;
  canSend?: boolean;
  rule: ReplacementRule;
  beforeSend?: () => void;
  footer?: string | null;
  sendLabel?: string;
}) {
  const [viewing, setViewing] = useState(false);
  const router = useRouter();
  const settings = usePlatformSettings((state) => state.settings);
  // The signed-in account, as the picker store holds it: the session store's module would pull its
  // listeners into every screen that draws this form.
  const userId = usePickerResume((state) => state.owner);
  const draftKey = receiptDraftKey(userId, order.id);
  const attemptKey = receiptAttemptKey(userId, order.id, rejection?.rejectedAt ?? null);
  const attempt = useReceiptSends((state) => state.attempts[attemptKey]);
  const reads = useReceiptSends((state) => state.reads[order.id]);
  const simulated = order.payments?.initial?.simulated === true;
  const qr = simulated ? null : paymentQrFromSettings(settings);
  const proof = usePaymentProof(draftKey, useAcceptFirstPayment, "payment_proof", order.id, payBy);
  const reference = useAcceptFirstPayment((state) => draftOf(state, draftKey, "reference"));
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<{ attempt: string; line: string; expired: boolean } | null>(null);
  const stored = proof.state.phase === "stored" && Boolean(proof.state.fileId);
  // The amount on screen when this proof was added: the receipt is for that transfer (review of #558).
  const fileId = stored ? (proof.state.fileId as string) : null;
  const hydrated = useQrShown((state) => state.hydrated);
  const proofAt = useQrShown((state) => proofAmountFor(state.proofs, draftKey, fileId));
  // A receipt added while this form is open is for the amount on screen. One already in the draft
  // with no amount of its own (from before this version) is added again, never sent with today's.
  const [foundFile] = useState(() => fileId);
  useEffect(() => {
    if (hydrated && fileId && proofAt == null && fileId !== foundFile) useQrShown.getState().recordProof(draftKey, fileId, amount);
  }, [hydrated, fileId, proofAt, foundFile, draftKey, amount]);
  const unbound = hydrated && fileId != null && proofAt == null && fileId === foundFile;
  const referenceCheck = checkPaymentReference(reference);
  const referenceOk = referenceCheck.ok;
  const readFromReceipt = proof.ocr.status === "filled" && reference === proof.ocr.reference;
  const sending = attempt?.phase === "sending";
  const waiting = blocked(attempt, reads);
  const checkAgain = needsCheckAgain(attempt, reads);
  // A refusal belongs to the receipt and reference it refused; a new one clears it.
  const current = `${proof.state.fileId ?? ""}|${reference.trim()}`;
  const sendDisabled = !canSend || !stored || !referenceOk || rule.disabled || waiting || sending;
  const send = async () => {
    if (sendDisabled || proofAt == null) return;
    // GRIDGO's time, read now: past the deadline nothing is sent and the order is read again.
    if (deadlinePassed(payBy, serverNow().getTime())) {
      setRefusal({ attempt: current, ...receiptRefusal("express_payment_expired") });
      onRead?.();
      return;
    }
    const store = useReceiptSends.getState();
    if (!store.begin(attemptKey, order.id)) return;
    // Put the keyboard away while the reference field still has focus. Once GRIDGO answers, the
    // panel swaps the form for the review and Android kept the keyboard up with nothing focused
    // (dev-client-layout-20261218). A refused send leaves the field there to tap again.
    Keyboard.dismiss();
    beforeSend?.();
    try {
      const result = await api.payExpress(order.id, {
        ...rule.body,
        method: "qr_ph",
        reference: reference.trim(),
        proofFileId: proof.state.fileId as string,
        // The amount the receipt was added at: a receipt for any other amount goes to Operations, never settles.
        expectedAmountMinor: proofAt,
      });
      store.finish(attemptKey);
      useAcceptFirstPayment.getState().forget(draftKey);
      useQrShown.getState().settle(attemptKey, draftKey);
      onResult(result);
    } catch (failure) {
      // Only a 4xx GRIDGO answered with a known code is a refusal. A 5xx, a timeout, a dropped
      // connection or an unreadable answer may have come after the receipt arrived: unknown until read.
      const outcome = receiptOutcome(failure, rejection ? undefined : () => true);
      if (outcome.kind === "refused") {
        store.finish(attemptKey);
        const { code } = outcome;
        setRefusal({
          attempt: current,
          ...(rejection ? receiptRefusal(code) : code === "express_payment_expired" ? receiptRefusal(code, true) : { line: rerouteErrorLine(code), expired: false }),
        });
      } else {
        store.uncertain(attemptKey);
        setRefusal({ attempt: current, line: RECEIPT_UNCERTAIN, expired: false });
      }
      onRead?.();
    }
  };
  const shownRefusal = refusal && (refusal.attempt === current || refusal.line === RECEIPT_UNCERTAIN) ? refusal : null;
  return (
    <>
      {simulated ? (
        <View className="gap-1 rounded-card bg-surface-variant p-3">
          <Text className="text-h2 font-bold text-text-primary">{api.formatPhp(amount)}</Text>
          <Text className="text-body text-text-secondary">Review order. Use a sample receipt and reference. No money moves.</Text>
        </View>
      ) : (
        <QrAmountCard
          amount={api.formatPhp(amount)}
          qr={
            <View className="items-center justify-center rounded-field bg-white p-1" style={{ width: QR_BOX_WIDTH, height: 120 }}>
              <Image
                source={paymentQrImageSource(qr?.imageUrl)}
                style={{ width: 96, height: 112 }}
                resizeMode="contain"
                accessibilityLabel="GRIDGO payment QR"
              />
            </View>
          }
        >
          <Text className="text-caption text-text-secondary">Any bank or e-wallet app</Text>
          <Pressable
            onPress={() => void savePaymentQrToPhotos(qr?.imageUrl).then((result) => setSaveNote(saveQrMessage(result)))}
            accessibilityRole="button"
            accessibilityLabel={SAVE_QR_A11Y}
            className="mt-1 min-h-11 self-start justify-center rounded-pill border border-outline px-4"
          >
            <Text className="text-button text-text-primary">{SAVE_QR_LABEL}</Text>
          </Pressable>
        </QrAmountCard>
      )}
      {!simulated && saveNote ? <Text className="text-caption text-text-secondary">{saveNote}</Text> : null}
      <View className="flex-row items-center gap-3 rounded-card bg-surface-variant p-3">
        {stored && proof.state.localUri ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View receipt"
            className="min-h-14 min-w-12 items-center justify-center rounded-field bg-surface"
            onPress={() => setViewing(true)}
          >
            <Image source={{ uri: proof.state.localUri }} resizeMode="contain" style={{ width: 48, height: 56, borderRadius: 6 }} accessibilityIgnoresInvertColors />
          </Pressable>
        ) : <PrintSticker name="receipt" size={36} />}
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-body font-bold text-text-primary" accessibilityLiveRegion="polite">
            {stored ? "Receipt added" : proof.state.phase === "sending" ? "Adding receipt…" : simulated ? "Add sample receipt" : "Add your receipt"}
          </Text>
          {proof.state.error ? (
            <Text className="text-caption text-error" accessibilityRole="alert">{proof.state.error}</Text>
          ) : !stored ? (
            <Text className="text-caption text-text-secondary">
              {simulated ? "Use a sample screenshot" : "Bank or e-wallet screenshot"}
            </Text>
          ) : proof.ocr.status === "reading" ? (
            <Text className="text-caption text-text-secondary" accessibilityLiveRegion="polite">Reading reference…</Text>
          ) : readFromReceipt ? (
            <Text className="text-caption text-text-secondary">Check the reference below.</Text>
          ) : null}
        </View>
        <Pressable
          onPress={() => void proof.pick()}
          disabled={proof.state.phase === "sending" || sending || waiting}
          accessibilityRole="button"
          accessibilityHint={stored ? "Choose a different receipt" : "Choose a payment screenshot"}
          className="min-h-12 min-w-12 items-center justify-center rounded-pill bg-surface px-3"
        >
          <Text className="text-body font-medium text-text-primary">{stored ? "Change" : "Add"}</Text>
        </Pressable>
      </View>
      {viewing && stored && proof.state.localUri ? (
        <ReceiptProofViewer visible uri={proof.state.localUri} label="Payment receipt" onClose={() => setViewing(false)} />
      ) : null}
      {stored ? (
        <View className="gap-1.5">
          <Text className="text-body font-medium text-text-primary">{simulated ? "Sample reference" : "Reference number"}</Text>
          <TextField
            value={reference}
            onChangeText={(next) => {
              proof.claim();
              useAcceptFirstPayment.getState().setReference(next);
            }}
            placeholder={simulated ? "Sample reference" : "From your receipt"}
            accessibilityLabel={simulated ? "Sample reference" : "Reference number from your receipt"}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!sending && !waiting}
            returnKeyType="done"
            invalid={reference.length > 0 && !referenceOk}
          />
          {!referenceCheck.ok && reference.length > 0 ? (
            <Text className="text-caption text-error" accessibilityRole="alert">{referenceCheck.reason}</Text>
          ) : null}
        </View>
      ) : null}
      {rule.field}
      {unbound ? <ErrorLine text={addReceiptAgainLine(amount)} /> : null}
      <ErrorLine text={shownRefusal?.line ?? null} />
      {shownRefusal?.expired ? (
        <Pressable onPress={() => router.push("/chat")} accessibilityRole="link" className="min-h-11 justify-center">
          <Text className="text-body font-medium text-text-primary underline">Message GRIDGO</Text>
        </Pressable>
      ) : null}
      {checkAgain ? (
        <>
          <Text className="text-body text-text-secondary">{CHECK_AGAIN_LINE}</Text>
          <PrimaryButton label="Check again" onPress={() => onRead?.()} />
        </>
      ) : (
        <PrimaryButton
          label={sending ? "Sending…" : waiting ? "Checking your order…" : simulated ? "Send sample receipt" : sendLabel}
          busy={sending}
          disabled={sendDisabled || proofAt == null}
          onPress={() => void send()}
        />
      )}
      {footer ? <Text className="text-center text-caption text-text-secondary">{footer}</Text> : null}
    </>
  );
}

/** The read after an unknown answer failed: the only way on is reading the order again. */
const CHECK_AGAIN_LINE = "Your order did not load, so the app still can't tell whether GRIDGO got your receipt. Check again before sending anything.";

/** Without GRIDGO's time the pay window has no number: GRIDGO ends it, and Pay stays until it does. */
const PAY_TIME_CHECKING = "Checking the time left to pay with GRIDGO";

function PayTimeChecking({ centred = false }: { centred?: boolean }) {
  return (
    <Text
      className={centred ? "text-center text-caption text-text-secondary" : "shrink text-body text-text-secondary"}
      accessibilityLiveRegion="polite"
    >
      {PAY_TIME_CHECKING}
    </Text>
  );
}

function PayWithin({ payBy, now, lead = "Pay within" }: { payBy: string | null; now: number; lead?: string }) {
  const clock = clockLabel(payBy, now);
  if (!clock) return null;
  if (clock === CLOCK_CHECKING) return <PayTimeChecking />;
  return (
    <Text className="text-body text-text-secondary" accessibilityLiveRegion="polite">
      {lead} <Text className="font-bold text-brand">{clock}</Text>
    </Text>
  );
}

/**
 * A home printer takes QR only. Pick up: the pickup point is unlocked for
 * this client alone. Delivery: the breakdown with the rider, and the four
 * steps from paying to the door.
 */
function HomePayPanel(props: PanelProps) {
  // Coming back for the receipt, or sending a new one, goes straight to the form.
  const [paying, setPaying] = useState(props.openReceipt === true || receiptRejection(props.order, props.now)?.status === "send");
  if (paying) return <QrPanel {...props} />;
  // The amount on the button the client tapped (review of #558, finding 2).
  const pay = () => {
    useExpressPayStart.getState().prepare(props.order.id, props.order.expressOrder?.payment?.options?.amountMinor);
    setPaying(true);
  };
  return props.order.fulfillmentMode === "delivery" || !props.order.expressOrder?.pickupPoint
    ? <HomeDeliveryPay {...props} onPay={pay} />
    : <PickupPointPanel {...props} onPay={pay} />;
}

function HomeDeliveryPay({ order, now, onPay }: PanelProps & { onPay: () => void }) {
  const colors = useThemeColors();
  const express = order.expressOrder as api.ExpressOrder;
  // The pay stage draws AmountChecking when GRIDGO sends no figure.
  const amount = express.payment?.options?.amountMinor as number;
  const rows = useMoneyRows(order, true);
  const drop = order.dropoff?.label ?? null;
  const ready = readyInLine(orderReadyAt(order), now);
  return (
    <>
      <View className="flex-row items-center gap-3">
        <TitleMark tone="success">
          <Check size={24} color={colors.surface} strokeWidth={3} aria-hidden />
        </TitleMark>
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary">Home printer accepted</Text>
          <Text className="text-body text-text-secondary">{order.payments?.initial?.simulated ? "Send sample proof so printing can start" : "Pay now so printing can start"}</Text>
        </View>
      </View>
      <MoneyBox rows={rows} />
      <Text className="text-caption font-bold uppercase text-text-secondary">Pay with</Text>
      <View className="flex-row gap-2">
        <View className="min-h-14 flex-1 items-center justify-center rounded-card border-2 border-action-yellow bg-surface-variant px-3 py-2" accessible accessibilityLabel="QR Ph, selected">
          <Text className="text-button text-text-primary">QR Ph</Text>
        </View>
        <View className="min-h-14 flex-1 items-center justify-center rounded-card border border-dashed border-outline px-3 py-2" accessible accessibilityLabel="Cash. Not for home printers">
          <Text className="text-button text-text-muted line-through">Cash</Text>
          <Text className="text-caption text-text-muted">Not for home printers</Text>
        </View>
      </View>
      <View className="gap-2">
        {[
          { title: order.payments?.initial?.simulated ? "Send sample proof" : "Pay with QR Ph", line: `Now · ${shortPesos(amount)}` },
          { title: "The home printer prints it", line: ready ?? "Once your payment is in" },
          { title: "Rider picks it up", line: "The rider gets the pickup point only" },
          { title: "Delivered to you", line: [drop, "show your PIN"].filter(Boolean).join(" · ") },
        ].map((step, index) => (
          <View key={step.title} className="flex-row items-start gap-3">
            <View className={index === 0 ? "h-6 w-6 items-center justify-center rounded-pill bg-action-yellow" : "h-6 w-6 items-center justify-center rounded-pill bg-surface-variant"}>
              <Text className={index === 0 ? "text-caption font-bold text-action-yellow-on" : "text-caption font-bold text-text-secondary"}>{index + 1}</Text>
            </View>
            <View className="min-w-0 flex-1">
              <Text className="text-body font-bold text-text-primary">{step.title}</Text>
              <Text className="text-caption text-text-secondary">{step.line}</Text>
            </View>
          </View>
        ))}
      </View>
      <PrimaryButton label={order.payments?.initial?.simulated ? "Continue to sample proof" : `Pay ${shortPesos(amount)} with QR Ph`} onPress={onPay} />
      <PayClock payBy={payByOf(express)} now={now} lead="Pay within" tail="to keep your slot." />
    </>
  );
}

function PickupPointPanel({ order, now, onPay }: PanelProps & { onPay: () => void }) {
  const colors = useThemeColors();
  const express = order.expressOrder as api.ExpressOrder;
  const point = express.pickupPoint as api.ExpressPickupPoint;
  const money = express.money;
  // The pay stage draws AmountChecking when GRIDGO sends no figure.
  const amount = express.payment?.options?.amountMinor as number;
  const openChat = useOpenShopChat(order.id);
  const ready = readyInLine(orderReadyAt(order), now);
  const pages = money?.printedPages ?? 0;
  const pagesWord = `${pages} ${pages === 1 ? "page" : "pages"}`;
  // 7AF18935: the parts only when they add up to the amount beside them.
  // A zero fee is left out, while extras, delivery and a discount are still named (7AF18935 second review).
  const parts = money
    ? expressSplit({
        printingMinor: money.printingMinor,
        feeMinor: money.gridgoFeeMinor,
        extrasMinor: money.extrasMinor,
        deliveryMinor: order.fulfillmentMode === "delivery" ? money.deliveryFeeMinor : 0,
        discounts: [{ label: "discount", minor: money.discountMinor }],
        totalMinor: amount,
      })
    : null;
  const split =
    parts && (expressShowsServiceFee(parts.feeMinor) || parts.extrasMinor > 0 || parts.deliveryMinor > 0 || parts.discounts.length > 0)
      ? parts
      : null;
  const summary = split
    ? [
        `${pagesWord} ${shortPesos(split.printingMinor)}`,
        ...(split.feeMinor > 0 ? [`${EXPRESS_SERVICE_FEE_LABEL} ${shortPesos(split.feeMinor)}`] : []),
        ...(split.extrasMinor > 0 ? [`extras ${shortPesos(split.extrasMinor)}`] : []),
        ...(split.deliveryMinor > 0 ? [`delivery ${shortPesos(split.deliveryMinor)}`] : []),
      ].join(" + ") + split.discounts.map((row) => ` − ${row.label} ${shortPesos(row.minor)}`).join("")
    : money
      ? pagesWord
      : null;
  return (
    <>
      <View className="flex-row items-center gap-3">
        <TitleMark tone="success">
          <Check size={24} color={colors.surface} strokeWidth={3} aria-hidden />
        </TitleMark>
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary">Pickup point unlocked</Text>
          <Text className="text-body text-text-secondary">Only you can see this · hides after pickup</Text>
        </View>
      </View>
      <View className="gap-0.5 rounded-card bg-surface-variant px-4 py-3">
        <Text className="text-body-lg font-bold text-text-primary">{pickupPointTitle(point)}</Text>
        <Text className="text-body text-text-secondary">
          {["The printer meets you here", point.barangay].filter(Boolean).join(" · ")}
        </Text>
        <Text className="text-body text-text-secondary">{[walkLine(point), ready ? ready[0].toLowerCase() + ready.slice(1) : null].filter(Boolean).join(" · ")}</Text>
      </View>
      <View className="flex-row gap-2">
        <SecondaryButton
          label="Directions"
          onPress={() => void Linking.openURL(directionsUrl(point))}
          icon={<Navigation size={18} color={colors.textPrimary} strokeWidth={2} aria-hidden />}
        />
        <SecondaryButton
          label="Message"
          onPress={openChat}
          icon={<MessageSquare size={18} color={colors.textPrimary} strokeWidth={2} aria-hidden />}
        />
      </View>
      <View className="flex-row items-center justify-between gap-3">
        <Text className="min-w-0 flex-1 text-body text-text-secondary">
          {summary ? `${summary} · ` : ""}
          <Text className="font-bold text-text-primary">QR Ph only</Text>
        </Text>
        <Text className="text-body-lg font-bold text-text-primary">{shortPesos(amount)}</Text>
      </View>
      <PrimaryButton label={order.payments?.initial?.simulated ? "Continue to sample proof" : `Pay ${shortPesos(amount)} with QR Ph`} onPress={onPay} />
      <PayClock payBy={payByOf(express)} now={now} lead="Pay within" tail="to keep your slot." />
    </>
  );
}

function CheckingPaymentPanel({ order, shop }: PanelProps) {
  const colors = useThemeColors();
  const express = order.expressOrder as api.ExpressOrder;
  const terms = qrTerms.get(order.id) ?? null;
  const minutes = express.payment?.review?.dueAt && express.payment.review.requestedAt
    ? Math.max(1, Math.round((Date.parse(express.payment.review.dueAt) - Date.parse(express.payment.review.requestedAt)) / 60_000))
    : 3;
  const pages = express.money?.printedPages ?? 0;
  return (
    <>
      <View className="flex-row items-center gap-3">
        <View className="h-14 w-14 items-center justify-center rounded-pill border-4 border-action-yellow">
          <Search size={20} color={colors.brand} strokeWidth={2.25} aria-hidden />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary">GRIDGO is checking your payment</Text>
          <Text className="text-body text-text-secondary">Usually within {minutes} min, {reviewHoursLine(terms?.reviewHours)}</Text>
        </View>
      </View>
      <View className="flex-row gap-2 rounded-card px-3 py-2.5" style={{ backgroundColor: `${colors.warning}26` }}>
        <CircleAlert size={18} color={colors.warning} strokeWidth={2} aria-hidden />
        <Text className="min-w-0 flex-1 text-body text-text-primary">
          {mismatchReviewLine(express.payment?.review) ?? (
            <>
              {terms?.instantMaxMinor != null ? `Orders over ${shortPesos(terms.instantMaxMinor)}` : "Larger orders"} are checked before
              printing. Your slot at {shop.name} is held for {minutes} min.
            </>
          )}
        </Text>
      </View>
      <StepList
        steps={[
          { label: `Receipt sent · ${pages} ${pages === 1 ? "page" : "pages"}`, state: "done" },
          { label: "GRIDGO checks payment", state: "current" },
          { label: "Shop prints", state: "next" },
        ]}
      />
    </>
  );
}

function PrintingReceiptPanel({ order, now, shop, onShowOrder }: PanelProps) {
  const printing = order.expressOrder?.status === "printing";
  const colors = useThemeColors();
  const reference = (order.payments?.initial as { reference?: string } | undefined)?.reference ?? null;
  return (
    <>
      <View className="flex-row items-center gap-3">
        <TitleMark tone="success">
          <Printer size={22} color={colors.surface} strokeWidth={2} aria-hidden />
        </TitleMark>
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary" numberOfLines={2}>
            {printing ? `${shop.name} is printing` : `${shop.name} accepted your order`}
          </Text>
          <Text className="text-body text-text-secondary">{readyLine(order, shop, now)}</Text>
        </View>
      </View>
      <StepList
        steps={[
          { label: shop.home ? "Printer accepted" : "Shop accepted", state: "done" },
          { label: reference ? `Receipt sent · Ref ${reference}` : "Receipt sent", state: "done" },
          { label: printing ? "Printing now" : "Cleared to print", state: "current" },
          { label: "GRIDGO confirms your payment", state: "next" },
        ]}
      />
      <View className="flex-row gap-2">
        <Info size={16} color={colors.info} strokeWidth={2} aria-hidden />
        <Text className="min-w-0 flex-1 text-caption text-text-secondary">
          You don&apos;t need to wait. If GRIDGO can&apos;t find your payment, we&apos;ll message you before pickup.
        </Text>
      </View>
      <PrimaryButton label="View order" onPress={onShowOrder} />
    </>
  );
}

/** A QR transfer happens outside GRIDGO: when the window closes the app cannot know whether money moved. */
const PAY_EXPIRED_LINE = "The time to pay ran out. If you already paid, message GRIDGO with your receipt.";

function PayExpiredPanel({ order, now }: { order: api.Order; now: number }) {
  const colors = useThemeColors();
  const router = useRouter();
  // After a rejected receipt, money may already have moved: never say nothing was charged.
  const rejection = receiptRejection(order, now);
  const words = rejection && ["expired", "closed"].includes(rejection.status) ? resendClosedWords(rejection) : null;
  return (
    <>
      <View className="flex-row items-center gap-3">
        <TitleMark tone="plain">
          <TimerOff size={22} color={colors.textPrimary} strokeWidth={2} aria-hidden />
        </TitleMark>
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary">{words?.title ?? "Time to pay ran out"}</Text>
          <Text className="text-body text-text-secondary">{words?.line ?? PAY_EXPIRED_LINE}</Text>
        </View>
      </View>
      {!rejection?.lateReceiptSent ? (
        <>
          <PrimaryButton label="Message GRIDGO" onPress={() => router.push("/chat")} />
          <SecondaryButton label="Back to home" onPress={() => router.dismissTo("/(tabs)/home")} />
        </>
      ) : (
        <PrimaryButton label="Back to home" onPress={() => router.dismissTo("/(tabs)/home")} />
      )}
    </>
  );
}

/** GRIDGO sent no figure for this payment: it is read again, never filled in from the order total. */
function AmountChecking({ onRead }: { onRead?: () => void }) {
  return (
    <View className="gap-2" accessibilityLiveRegion="polite">
      <Text className="text-body text-text-secondary">Checking the amount with GRIDGO…</Text>
      <SecondaryButton label="Try again" onPress={() => onRead?.()} />
    </View>
  );
}

/**
 * Operations rejected a receipt after the shop started printing on it
 * (gridgo-api#573): the order keeps going, handover waits, and GRIDGO takes a
 * new QR receipt through Express Pay with no time limit and no cash.
 */
function ResendReceiptPanel({ order, now, onResult, onRead, onDetails }: PanelProps) {
  const rule = useReplacementRule(order);
  const rejection = receiptRejection(order, now) as ReceiptRejection;
  // GRIDGO's own figure for this payment, never a total that may carry other charges.
  const amount = order.payments?.initial?.amountMinor ?? null;
  // The receipt form binds the new receipt to its amount in the saved record: until that record is
  // read from the phone, this waits (or offers Try again) rather than showing a Send that cannot work.
  const hydrated = useQrShown((state) => state.hydrated);
  return (
    <>
      <ResendIntro rejection={rejection} wait={resendWaitLine(order)} />
      {!hydrated ? (
        <SavedPayLoading />
      ) : amount == null ? (
        <AmountChecking onRead={onRead} />
      ) : (
        <ReceiptForm
          order={order}
          amount={amount}
          payBy={null}
          rejection={rejection}
          onResult={onResult}
          onRead={onRead}
          rule={rule}
          sendLabel="Send new receipt"
        />
      )}
      <Pressable onPress={() => onDetails?.()} accessibilityRole="link" className="min-h-11 items-center justify-center">
        <Text className="text-body text-text-secondary underline">Order details</Text>
      </Pressable>
    </>
  );
}

/** The new receipt is with GRIDGO: the same wait a first receipt has, and handover after it. */
function ResendCheckingPanel({ order, onDetails }: PanelProps) {
  const colors = useThemeColors();
  const reference = order.payments?.initial?.reference ?? null;
  const pickup = order.fulfillmentMode !== "delivery";
  return (
    <>
      <View className="flex-row items-center gap-3">
        <View className="h-14 w-14 items-center justify-center rounded-pill border-4 border-action-yellow">
          <Search size={20} color={colors.brand} strokeWidth={2.25} aria-hidden />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary">GRIDGO is checking your new receipt</Text>
          <Text className="text-body text-text-secondary">
            {pickup ? "Pickup waits until it is confirmed." : "Delivery waits until it is confirmed."}
          </Text>
        </View>
      </View>
      <StepList
        steps={[
          { label: reference ? `New receipt sent · Ref ${reference}` : "New receipt sent", state: "done" },
          { label: "GRIDGO checks payment", state: "current" },
          { label: pickup ? "Pick it up" : "Delivered to you", state: "next" },
        ]}
      />
      <SecondaryButton label="Order details" onPress={() => onDetails?.()} />
    </>
  );
}

const RECEIPT_KEPT_MOVED = "That receipt was for the earlier attempt. Your request moved to a new one, which you can open now.";

/** A receipt GRIDGO kept for Operations to reconcile by hand: never Pay, never "nothing was charged". */
function ReceiptKeptPanel({ order, onDetails, onFollow }: PanelProps) {
  const colors = useThemeColors();
  // The request moved on while GRIDGO kept this attempt's receipt: said first, then the way on.
  const next = order.expressOrder?.request?.nextOrderId ?? order.expressOrder?.reroute?.nextOrderId ?? null;
  return (
    <>
      <View className="flex-row items-center gap-3" accessible accessibilityLiveRegion="polite">
        <TitleMark tone="plain">
          <Receipt size={22} color={colors.textPrimary} strokeWidth={2} aria-hidden />
        </TitleMark>
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary">{RECEIPT_KEPT.title}</Text>
          <Text className="text-body text-text-secondary">{RECEIPT_KEPT.line}</Text>
          {next ? <Text className="text-body text-text-secondary">{RECEIPT_KEPT_MOVED}</Text> : null}
        </View>
      </View>
      {next ? <PrimaryButton label="Open the new attempt" onPress={() => onFollow?.(next)} /> : null}
      <SecondaryButton label="Order details" onPress={() => onDetails?.()} />
    </>
  );
}

/** GRIDGO no longer takes a receipt on this order: what happened and who sorts it out. */
function ResendClosedPanel({ order, now, onDetails }: PanelProps) {
  const colors = useThemeColors();
  const router = useRouter();
  const rejection = receiptRejection(order, now) as ReceiptRejection;
  const words = resendClosedWords(rejection);
  return (
    <>
      <View className="flex-row items-center gap-3">
        <TitleMark tone="warning">
          <CircleAlert size={22} color={colors.warning} strokeWidth={2} aria-hidden />
        </TitleMark>
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary">{words.title}</Text>
          <Text className="text-body text-text-secondary">{words.line}</Text>
        </View>
      </View>
      {rejection.lateReceiptSent ? null : <RejectionNote rejection={rejection} />}
      {rejection.lateReceiptSent ? null : <PrimaryButton label="Message GRIDGO" onPress={() => router.push("/chat")} />}
      <SecondaryButton label="Order details" onPress={() => onDetails?.()} />
    </>
  );
}
