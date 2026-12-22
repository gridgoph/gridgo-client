import { OrdersBackButton } from "@/components/OrdersBackButton";
import { OrderDocumentState } from "@/components/OrderDocumentState";
import { OrderNotices } from "@/components/OrderNotices";
import { CashOrderCard } from "@/components/CashOrderCard";
import { cashDebtOutstanding, cashOrderLine, isCashOrder } from "@/lib/cash";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { PrintSticker } from "@/components/PrintSticker";
import { RatingStar } from "@/components/icons/RatingStar";
import { ChevronRight, Share2 } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter, type Href } from "expo-router";
import Animated, { FadeIn } from "react-native-reanimated";
import { Screen } from "@/components/Screen";

import { AcknowledgementReceiptEntry } from "@/components/AcknowledgementReceiptEntry";
import { BasketGroupsCard } from "@/components/BasketGroupsCard";
import { SampleLinkCard } from "@/components/SampleLinkCard";
import { CorrectionCard } from "@/components/CorrectionCard";
import { ErrorState } from "@/components/ErrorState";
import { DropoffConfirmationCard } from "@/components/DropoffConfirmationCard";
import { DeliveryPinCard } from "@/components/deliveryPin/DeliveryPinCard";
import { ChangeHistory } from "@/components/orderChange/ChangeHistory";
import { ChangeRequestCard } from "@/components/orderChange/ChangeRequestCard";
import { DeliveryChatRow } from "@/components/DeliveryChatRow";
import { ShopChatRow, useUnreadShopChat } from "@/components/ShopChatRow";
import { MissedCallNotice } from "@/components/call/MissedCallNotice";
import { PickupCounterCard } from "@/components/PickupCounterCard";
import { DeliveryHandoverCard } from "@/components/DeliveryHandoverCard";
import { HubClaimCard } from "@/components/HubClaimCard";
import { DropOffPill } from "@/components/express/ExpressChrome";
import { DropOffOrderCard } from "@/components/scanCopy/DropOffOrderCard";
import { FormScreen } from "@/components/FormScreen";
import { IssueWindowCard } from "@/components/IssueWindowCard";
import { JobCompleteCard } from "@/components/JobCompleteCard";
import { OrderTabs, type OrderTab } from "@/components/OrderTabs";
import { OrderHelpRow } from "@/components/OrderHelpRow";
import { QuickActionIcon } from "@/components/QuickActionIcon";
import { OrderReference } from "@/components/OrderReference";
import { MemberPerkRow } from "@/components/MemberParts";
import { OrganizationDiscountRow } from "@/components/OrganizationDiscount";
import { VoucherDiscountRow } from "@/components/VoucherDiscountRow";
import { MEMBER_PERK_LABEL } from "@/lib/memberships";
import { VOUCHER_LABEL, VOUCHER_SHARE_LABEL } from "@/lib/vouchers";
import { PaymentPanel, PaymentUnderReviewCard } from "@/components/PaymentPanel";
import { ReceiptRejectedCard } from "@/components/express/ReceiptRejectedCard";
import { expressPaymentEntry } from "@/lib/expressResend";
import { isAcceptFirst } from "@/lib/acceptFirst";
import { useServerDeadlineNow } from "@/hooks/useServerDeadlineNow";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ArtworkPanel } from "@/components/ArtworkPanel";
import { DesignLinkRow } from "@/components/DesignLinkRow";
import { ExactColoursRecord } from "@/components/ExactColoursRecord";
import { ApprovalRecordSummary } from "@/components/approval/ApprovalRecordSummary";
import { FoldSection } from "@/components/FoldSection";
import { OrderSummary } from "@/components/oneOrder/OrderSummary";
import { oneOrderOn } from "@/lib/oneOrder";
import { useOrderRequest } from "@/store/oneOrders";
import { LatestProgressCard } from "@/components/LatestProgressCard";
import { CoverSpineRecord } from "@/components/CoverSpineRecord";
import { NoteRow, ProductionSpecifications } from "@/components/ProductionSpecifications";
import { ProofDecision } from "@/components/ProofDecision";
import { RefundEntryRow, RefundOrderCard } from "@/components/refund/RefundOrderCard";
import { RescheduleCard } from "@/components/RescheduleCard";
import { ShopRecoveryCard } from "@/components/ShopRecoveryCard";
import { VoucherCashBlockedCard } from "@/components/express/VoucherCashBlocked";
import { VOUCHER_CASH_BLOCKED_TITLE, voucherCashBlocked, voucherCashBlockedLine } from "@/lib/voucherCashBlocked";
import { SurveyCard } from "@/components/survey/SurveyCard";
import { DeliveryTrackingScreen } from "@/components/tracking/DeliveryTrackingScreen";
import { PushEnableCard } from "@/components/PushEnableCard";
import { ReadyTime } from "@/components/ReadyTime";
import { ReviewScheduleCard } from "@/components/ReviewScheduleCard";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SkeletonLine, SkeletonList, SkeletonPill } from "@/components/Skeleton";
import { ServiceFeeRow } from "@/components/ServiceFeeRow";
import { SpecRow } from "@/components/SpecRow";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { formatPhp } from "@/lib/api";
import { installmentStatusLabel, userFacingError } from "@/lib/copy";
import { formatDeadline } from "@/lib/deadline";
import { deliveryChatOf, deliveryChatRoute } from "@/lib/deliveryChat";
import { shopChatOf, shopChatRoute, showsShopChatEntry } from "@/lib/shopChat";
import { callWindowOpen, orderHasCalls } from "@/lib/orderCalls";
import {
  collectsAtOffice,
  collectsAtShop,
  formatPriceRange,
  isAwaitingCollectionState,
  isClientCorrectionState,
  isIssueWindowState,
  isProofApprovalState,
  isTrackingState,
  orderNextAction,
  orderTotalMinor,
  orderWaitingOn,
} from "@/lib/orderState";
import { isJobComplete } from "@/lib/jobComplete";
import { handoverKind, isHubHandover } from "@/lib/handover";
import {
  installmentLabel,
  installmentUnderReview,
  isInstallmentSubmitted,
  payableInstallment,
  paymentInstallment,
  paysInFull,
} from "@/lib/payment";
import { physicalInvoiceEntry, physicalInvoiceRequestsEnabled } from "@/lib/physicalInvoice";
import { cleanLabel, lineAttachments } from "@/lib/artworkAttachments";
import { orderArtwork } from "@/lib/orderArtwork";
import { receiptEntryShown } from "@/lib/receipt";
import { orderReference } from "@/lib/orderReference";
import {
  artworkSummary,
  cashCheckoutAmount,
  helpSummary,
  paymentSummary,
  showsReceivedView,
  specificationsSummary,
} from "@/lib/orderSections";
import { canRate } from "@/lib/rating";
import { readyEarlyLabel } from "@/lib/readyTime";
import { orderFinish } from "@/lib/orderFinish";
import { approvalSummaryLine } from "@/lib/approvalProof";
import { fileChangeEntry } from "@/lib/expressReplacement";
import { currentRefund, refundEntry } from "@/lib/refunds";
import { appliedChangeLine, deliveryPinNeedsClient } from "@/lib/deliveryPin";
import { changeItemName, changeNeedsClient, changeRequestView, paidChanges } from "@/lib/orderChanges";
import { rescheduleView } from "@/lib/reschedule";
import { isShopMoveTopUp, shopMoveLines, shopRecoveryView } from "@/lib/shopRecovery";
import { useOrderShare } from "@/store/orderShare";
import { useSurvey } from "@/store/survey";
import { useFoundingTester } from "@/store/foundingTester";
import { useSession } from "@/store/session";
import { expressOrderPrinting } from "@/lib/expressMoneySplit";
import { EXPRESS_SERVICE_FEE_LABEL, orderPrintingMinor, serviceFeeVisibleToClient, showsServiceFee } from "@/lib/serviceFee";
import { orderDisplayTitle } from "@/lib/productionSpecs";
import { latestLowered, loweredTotalLine, priceChangesOf } from "@/lib/priceDiscussion";
import { usePlatformSettings } from "@/store/platformSettings";
import { openingHoursLines, orderReviewView, upcomingClosures } from "@/lib/operatingHours";
import { mayHaveSurvey } from "@/lib/foundingTester";
import { SHARE_ORDER_A11Y, SHARE_ORDER_LABEL, mayShareOrder, repeatDue } from "@/lib/orderShare";
import { describeQuantity } from "@/lib/quantity";
import { EMPTY_TAXONOMY, taxonomyLabel, type Taxonomy } from "@/lib/taxonomy";
import { zoneName, type Zone } from "@/lib/zones";
import { readsAcknowledgementReceipt } from "@/lib/acknowledgementReceipt";
import { sampleBatchHref } from "@/lib/sampleFirst";
import { firstPaymentDueAfterRejection, trackerOf, trackerOffered } from "@/lib/orderTracker";

/**
 * One print job, end to end.
 *
 * The screen opens with what is happening and what — if anything — the client
 * has to do about it. Exactly one action zone renders at a time, so the single
 * yellow control is always the real next step. Everything below it is the
 * record: the specification agreed, the money as the client is owed it, and
 * who did what, when.
 */
export default function OrderDetailScreen() {
  const { id, full, from } = useLocalSearchParams<{ id: string; full?: string; from?: string }>();
  const owner = useSession((s) => s.user?.id);
  if (typeof id !== "string" || !id.trim()) {
    return <OrderDocumentState title="Choose an order" body="Select an order to see its details." />;
  }
  return <OrderDetail key={JSON.stringify([owner, id])} id={id} full={full} from={from} />;
}

function OrderDetail({ id, full, from }: { id: string; full?: string; from?: string }) {
  const router = useRouter();
  const colors = useThemeColors();
  const reducedMotion = useReducedMotion();
  const user = useSession((s) => s.user);

  const [order, setOrder] = useState<api.Order | null>(null);
  // GRIDGO's time at the Express pay deadline and on foreground: an open page moves on with it.
  const payNow = useServerDeadlineNow(order?.expressOrder?.payBy ?? null);
  const refundNow = useServerDeadlineNow(order?.issueWindowExpiresAt);
  const [product, setProduct] = useState<api.CatalogProduct | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [taxonomy, setTaxonomy] = useState<Taxonomy>(EMPTY_TAXONOMY);
  /** Null until read, and after a failed read: no entry is offered blind. */
  const [refunds, setRefunds] = useState<api.Refund[] | null>(null);
  /** The multi-shop basket this order is one group of, when it is one. */
  const [basket, setBasket] = useState<api.Basket | null>(null);
  /**
   * The handover credential (gridgo-api#124/#125): null when this order has
   * none right now, `"error"` when the read failed — a claim code is not
   * something to guess at, so a failure says so and offers a retry.
   */
  const [cashDetail, setCashDetail] = useState<api.CashDetail | null | "error">(null);
  const [handover, setHandover] = useState<api.OrderHandover | null | "error">(null);
  /**
   * The delivery acknowledgement receipt (gridgo-rider#152). Not inlined on
   * the order, so it is read beside it once the job has left the shop: null
   * when none is issued, `"error"` when the read failed.
   */
  const [ackReceipt, setAckReceipt] = useState<api.AcknowledgementReceipt | null | "error">();
  const [error, setError] = useState<string | null>(null);
  // OrderDetail is keyed by order id. Switching shop groups always opens Status.
  const [tab, setTab] = useState<OrderTab>("Status");
  // Returning from a low-score survey should reveal the form, including
  // when the previous order scroll position was far down the page.
  const reportRequested = useSurvey((s) => !!id && s.reportIntent === id);
  const scroller = useRef<{ scrollTo?: (opts: { y: number; animated?: boolean }) => void }>(null);
  const [statusTop, setStatusTop] = useState(0);
  const revealed = useRef(false);
  useEffect(() => {
    if (!reportRequested) {
      revealed.current = false;
      return;
    }
    if (revealed.current || !statusTop || tab !== "Status" || order?.state !== "issue_window_open") return;
    const frame = requestAnimationFrame(() => {
      scroller.current?.scrollTo?.({ y: Math.max(0, statusTop - 8), animated: false });
      revealed.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [order?.state, reportRequested, statusTop, tab]);
  useEffect(() => () => {
    const state = useSurvey.getState();
    if (state.reportIntent === id) state.clearReport();
  }, [id]);
  const unreadShopChat = useUnreadShopChat(id);

  const loadSequence = useRef(0);
  /** Whether this screen is the one on top: the share card's repeat only opens over it. */
  const focusedRef = useRef(false);
  /** Orders whose one repeat of the share card this screen has opened. */
  const repeatOpened = useRef(new Set<string>());
  /**
   * Orders this visit came straight back to from "Maybe later": no repeat on
   * this visit. Taken when the screen gains focus and forgotten when it loses
   * it, so the next deliberate visit is a later one.
   */
  const heldVisitRef = useRef(new Set<string>());
  const share = useOrderShare((state) => (id ? state.shares[id] : undefined));
  // `load` stays keyed to the order alone; the router it pushes with is read late.
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  });
  const loadSettings = usePlatformSettings((state) => state.load);
  const request = useOrderRequest(id);
  const platformSettings = usePlatformSettings((state) => state.settings);
  const readReceipt = useCallback(async (current: api.Order, sequence: number) => {
    if (!readsAcknowledgementReceipt(current)) return;
    // An issued receipt can stay visible. An earlier absence cannot explain the new delivery state.
    setAckReceipt((previous) => previous && previous !== "error" ? previous : undefined);
    const receipt = await api.getAcknowledgementReceipt(current.id).catch(() => "error" as const);
    if (sequence === loadSequence.current) setAckReceipt(receipt);
  }, []);
  const applyOrderUpdate = useCallback((updated: api.Order) => {
    const sequence = ++loadSequence.current;
    void readReceipt(updated, sequence);
    setOrder(updated);
    setError(null);
  }, [readReceipt]);
  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    if (!id) return;
    try {
      const current = await api.getOrder(id);
      if (sequence !== loadSequence.current) return;
      if (current.id !== id) throw new Error("Unexpected order");
      if (current.orderType === "express" && full !== "1") {
        routerRef.current.replace({ pathname: "/express/order/[id]", params: { id: current.id } });
        return;
      }

      // A basket total, cash debt or claim code can change the primary action.
      // Everything else enriches the record after the first paint.
      const primary = Promise.all([
        current.basketId ? api.getBasket(current.basketId).catch(() => null) : null,
        !cashDebtOutstanding(current) && handoverKind(current) ? api.getOrderHandover(current.id).catch(() => "error" as const) : null,
        isCashOrder(current) ? api.getOrderCash(current.id).catch(() => "error" as const) : null,
      ]);
      const refundRead = api.listOrderRefunds(id).catch(() => null).then((list) => {
        if (sequence === loadSequence.current) setRefunds(list);
      });
      const receiptRead = readReceipt(current, sequence);
      const labels = Promise.all([
        current.productId ? api.listCatalog().catch(() => []) : [],
        current.zone ? api.listZones().catch(() => []) : [],
        api.getTaxonomy().catch(() => EMPTY_TAXONOMY),
      ]).then(([catalog, zoneList, tree]) => {
        if (sequence !== loadSequence.current) return;
        setProduct(catalog.find((entry) => entry.id === current.productId) ?? null);
        setZones(zoneList);
        setTaxonomy(tree ?? EMPTY_TAXONOMY);
      });
      const [group, credential, cash] = await primary;
      if (sequence !== loadSequence.current) return;
      setHandover(credential);
      setCashDetail(cash);
      setBasket(group);
      setOrder(current);
      setError(null);
      // The post-order survey lives in its own store, read alongside the
      // order so a completed hand-over, a skip or a send shows on return.
      const surveyRead = mayHaveSurvey(useSession.getState().user, current)
        ? useSurvey.getState().load(current.id)
        : undefined;
      // The share card (gridgo-client#341): a delivered order's Share button,
      // and the one repeat of a card put off after the survey. Card events and
      // taps the network lost go first, in order, so the read below reflects them.
      if (mayShareOrder(useSession.getState().user, current)) {
        void useOrderShare
          .getState()
          .flush()
          .then(() => useOrderShare.getState().load(current.id))
          .then(async (read) => {
            if (!read?.card.showFromOrder) return;
            await surveyRead;
            const feedback = useSurvey.getState();
            if (feedback.surveys[current.id]?.needsFollowUp || feedback.reportIntent === current.id) return;
            if (current.heldPayment?.status === "disputed" || current.refundHold) return;
            const shares = useOrderShare.getState();
            if (sequence !== loadSequence.current || !focusedRef.current) return;
            const held = heldVisitRef.current.has(current.id) || shares.repeatUnconfirmed(current.id);
            if (!repeatDue(read, held)) return;
            if (shares.presenting || shares.hold || useFoundingTester.getState().showing) return;
            if (repeatOpened.current.has(current.id)) return;
            repeatOpened.current.add(current.id);
            shares.setPresenting({ orderId: current.id, presentation: "order_repeat" });
            routerRef.current.push({ pathname: "/order/share", params: { orderId: current.id, presentation: "order_repeat" } });
          });
      }
      // This screen is where a client tracks the job, so opening it is the
      // Founding Tester "Track your order" step. Only here: an order showing
      // on Home is not one the client opened. The store sends it once.
      void useFoundingTester.getState().acknowledgeTracking(current);
      await Promise.all([refundRead, receiptRead, labels]);
    } catch (e) {
      if (sequence !== loadSequence.current) return;
      setError(
        userFacingError(e, "Could not load this order. Go back to Orders and open it again."),
      );
    }
  }, [id, full, readReceipt]);

  useLiveRefresh(["orders", "dispatch", "claims", "payouts"], load, { refreshOnFocus: false });
  // The delivery map's window opened or closed: only the order itself moved.
  const reloadOrder = useCallback(() => {
    if (!id) return;
    void api.getOrder(id).then(applyOrderUpdate).catch(() => undefined);
  }, [id, applyOrderUpdate]);

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      if (id && useSurvey.getState().reportIntent === id) {
        heldVisitRef.current.add(id);
        setTab("Status");
      }
      if (id && useOrderShare.getState().takePutOff(id)) heldVisitRef.current.add(id);
      void load();
      void loadSettings({ refresh: true }).catch(() => undefined);
      return () => {
        focusedRef.current = false;
        heldVisitRef.current.clear();
        loadSequence.current++;
      };
    }, [id, load, loadSettings]),
  );

  /*
    An order can be opened with nothing behind it — a notification tap, a deep
    link, a cold start on this route. The native stack hides its own back
    control when there is no history, and this screen is not a tab, so without
    this the client would be left with only OS gestures. `replace` rather than
    `push`, because there is no stack to grow.
  */
  const exitToOrders = () => router.replace("/(tabs)/orders");
  const stranded = !router.canGoBack();
  const headerEscape = stranded ? (
    <Stack.Screen
      options={{
        headerLeft: () => <OrdersBackButton onPress={exitToOrders} />,
      }}
    />
  ) : null;

  if (error && !order) {
    return (
      <Screen edges={["bottom"]}>
        {headerEscape}
        <View className="gg-page gap-3 pt-6">
          <ErrorState label="Could not load order" body={error} onRetry={() => void load()} />
          <SecondaryButton
            label="Back to orders"
            onPress={stranded ? exitToOrders : () => router.back()}
          />
        </View>
      </Screen>
    );
  }

  if (!order) {
    return (
      <Screen edges={["bottom"]}>
        {headerEscape}
        <View className="gg-page gap-4 pt-6">
          <Text className="text-body text-text-muted">Loading this order…</Text>
          {/*
            Shaped like the screen it becomes — the state line, the job title,
            then the specification and money cards — so the page does not
            resettle around the client the moment the order lands.
          */}
          <View className="gap-3">
            <SkeletonPill width="w-32" />
            <SkeletonLine width="w-3/4" height="h-7" />
            <SkeletonLine width="w-1/2" height="h-5" />
          </View>
          <View className="mt-4">
            <SkeletonList count={2} />
          </View>
        </View>
      </Screen>
    );
  }

  if (order.orderType === "scan_copy" && order.scanCopy && full !== "1") {
    const ref = orderReference(order.id);
    const headerTitle = ref ? `Order #${ref}` : "Order";
    return (
      <Screen edges={["bottom"]}>
        <Stack.Screen
          options={{
            title: headerTitle,
            headerRight: () => <DropOffPill />,
            ...(stranded
              ? {
                  headerLeft: () => <OrdersBackButton onPress={exitToOrders} />,
                }
              : {}),
          }}
        />
        <DropOffOrderCard
          order={order}
          onReload={() => void load()}
          onFullDetails={() => router.push({ pathname: "/order/[id]", params: { id: order.id, full: "1" } })}
        />
      </Screen>
    );
  }

  const nextAction = orderNextAction(order);
  const oneOrderEnabled = oneOrderOn(platformSettings);
  const waitingOn = orderWaitingOn(order, oneOrderEnabled);
  // Out of hours, or held by a closure: the card under the docket says when
  // GRIDGO reviews the artwork, so the docket does not say it twice.
  const reviewWait = orderReviewView(order);
  const unit = order.unit || product?.unit || "";
  // Delivered, collected or cancelled: said in place of the ready time (Specifications).
  const finishLine = orderFinish(order);
  const family = product?.family ?? null;
  const materialLabel = taxonomyLabel(taxonomy, order.material);
  const finishLabel = order.finish ? taxonomyLabel(taxonomy, order.finish) : null;
  /*
    A cancelled shop group of a multi-shop order is out of the basket's one
    payment: the other groups carry it, so this group asks nothing about it
    and its share is settled on its own.
  */
  const groupStopped = Boolean(order.basketId) && order.state === "cancelled";
  // An accept-first Express payment is never the ordinary installment form, whose route refuses
  // it (`express_pay_route_required`): it leads to the Express screen instead (gridgo-api#573).
  const expressPay = expressPaymentEntry(order, payNow);
  const installmentDue = groupStopped ? null : payableInstallment(order);
  const payable = isAcceptFirst(order.expressOrder) && installmentDue === "downpayment" ? null : installmentDue;
  const underReview = groupStopped ? null : installmentUnderReview(order);
  /*
    A closed job tells its own story in the card below the title: how it
    arrived, that nothing was wrong with it, that it is paid. The one-line
    wait and the "we will tell your phone" offer both belong to a job that
    is still going, so neither is drawn once it is over.
  */
  const finished = isJobComplete(order.state);
  /*
    Whether there is an action zone at all. The zone used to render as an empty
    Animated.View on every state that has nothing to ask for — invisible, but
    still taking a `gap-8` between the heading and whatever came next, which is
    a stripe of dead canvas on the states a client sees most.
  */
  const refund = refunds ? refundEntry(order, refunds, refundNow) : null;
  const paidComplaint = refund?.kind === "paid" ? refund : null;
  const existingRefund = currentRefund(refunds);
  const openRefund = () =>
    router.push({ pathname: "/order/refund", params: { orderId: order.id } });
  /*
    An open refund pauses the job. Proofs, corrections, payments and the
    issue window all wait on Operations' decision, so the refund is the whole
    action zone — and the one thing on screen that says why nothing moves.
  */
  /*
    A shop that could not take the job, or asked for more time, stops it on
    the client's decision (gridgo-supplier#101/#102). That decision is the
    action zone until it is made; once a refund is chosen, the refund is.
  */
  // Cash was chosen before it closed for this voucher: GRIDGO's message, and closing the order once
  // its recovery is open, take the place of the recovery card's own choices.
  const cashBlocked = voucherCashBlocked(order);
  const recovery = shopRecoveryView(order);
  const reschedule = recovery ? null : rescheduleView(order);
  // The shop asked to change the job while printing it (report F9FCD485).
  const changeView = changeRequestView(order);
  const cashDebt = cashDebtOutstanding(order);
  const actionZone = order.refundHold && existingRefund
    ? "refund"
    : order.refundHold
      ? null
      : cashBlocked
        ? "voucher_cash"
      : recovery
        ? "recovery"
        : reschedule
          ? "reschedule"
          : cashDebt
            ? "cash"
          : isProofApprovalState(order.state)
    ? "proof"
    : isClientCorrectionState(order.state)
      ? "correction"
      : expressPay
        ? "express_receipt"
      : payable
        ? "pay"
        : changeView
          ? "change"
        : deliveryPinNeedsClient(order)
          ? "pin"
        : underReview
          ? "review"
          : isIssueWindowState(order.state)
            ? "issue"
            : canRate(order)
              ? "rate"
              : null;

  /*
    Design links travel with each item. They are artwork as much as a file is,
    so they are listed with the files rather than inside the specification.
  */
  const designLinks = (order.productionItems ?? []).flatMap((item) =>
    lineAttachments(item).flatMap((entry) =>
      entry.kind === "link"
        ? [{ link: { formatCode: entry.formatCode, url: entry.url }, label: cleanLabel(entry.label), itemName: item.itemName }]
        : [],
    ),
  );
  const artworkFiles = orderArtwork(order);
  const designLinkRows = designLinks.map(({ link, label, itemName }) => (
    <DesignLinkRow key={`${itemName}:${link.formatCode}:${link.url}`} link={link} name={label} />
  ));
  const reference = orderReference(order.id);
  const openChat = () => router.push(reference ? { pathname: "/chat", params: { orderRef: reference } } : "/chat");
  // While the rider has the job the tracking card carries the way in; once it
  // is delivered the conversation is read-only for a day and sits down here.
  const chatSummary = deliveryChatOf(order);
  const deliveredChat = chatSummary?.status === "read_only" ? chatSummary : null;
  const openRiderChat = () => router.push(deliveryChatRoute(order.id));
  // From the shop's acceptance until the check window closes, then kept as a record (#246).
  const shopChat = shopChatOf(order);
  const shopChatEntryShown = showsShopChatEntry(shopChat) ? shopChat : null;
  // A refund hold pauses tracking even before GRIDGO creates the refund request.
  const shopDecision = Boolean(order.refundHold) || actionZone === "recovery" || actionZone === "reschedule" || actionZone === "voucher_cash";
  /*
    While a rider is bringing it to them, the map is the screen and the order
    rides in the panel under it (gridgo-client#232). A collected job is not
    watched — the rider only moves it between two of GRIDGO's own places.
  */
  const delivering = !collectsAtOffice(order) && isTrackingState(order.state);

  /*
    The order is with the client (report 5A28D524): the screen opens on the
    check window and its countdown — or, once that has closed, the job
    complete — then the rating, then one way to get help. The history moves to Details.
  */
  const received = showsReceivedView(order, actionZone);
  const approvalSummary = approvalSummaryLine(order);

  /* A delivered order can be shared any time, as often as the client likes. */
  const shareButton = share?.available && share.orderId === order.id ? (
    <Pressable
      onPress={() => router.push({ pathname: "/order/share", params: { orderId: order.id, presentation: "manual" } })}
      accessibilityRole="button"
      accessibilityLabel={SHARE_ORDER_A11Y}
      testID="order-share"
      className="gg-touch min-h-11 flex-row items-center gap-1.5 rounded-pill border border-outline bg-surface px-3 py-1"
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      <Share2 size={14} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
      <Text className="text-caption font-medium text-text-primary">{SHARE_ORDER_LABEL}</Text>
    </Pressable>
  ) : null;

  /* The receipt, one tap from the heading at every status after payment (B2911823). */
  const receiptButton = receiptEntryShown(order) ? (
    <Pressable
      onPress={() => router.push({ pathname: "/order/receipt", params: { orderId: order.id, from: "order" } })}
      accessibilityRole="button"
      accessibilityLabel="View receipt"
      testID="order-receipt"
      className="gg-touch min-h-11 flex-row items-center gap-1.5 rounded-pill border border-outline bg-surface px-3 py-1"
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      <PrintSticker name="receipt" size={26} />
      <Text className="text-body font-medium text-text-primary">Receipt</Text>
    </Pressable>
  ) : null;

  const heading = (
    <View className="gap-2">
      <Text accessibilityRole="header" className="text-h2 font-bold text-text-primary">{orderDisplayTitle(order)}</Text>
      {/* Wraps: at large text on a 320 dp phone the reference and its actions do not fit on
          one line, and Receipt was clipped (QA dev-voucherhistory-20261218). The actions then
          sit under the reference, whole. */}
      <View testID="order-heading-row" className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <View className="max-w-full">
          <OrderReference id={order.id} wrap />
        </View>
        {receiptButton || shareButton ? (
          <View testID="order-heading-actions" className="flex-row flex-wrap items-center gap-2">
            {receiptButton}
            {shareButton}
          </View>
        ) : null}
      </View>
    </View>
  );

  /* A sample, or a batch made from one, and the way to its other half (gridgo-api#222). */
  const sampleLink = (
    <SampleLinkCard
      order={order}
      onOpenOrder={(orderId) => router.push({ pathname: "/order/[id]", params: { id: orderId } })}
      onOpenSample={(draftId) => router.push(sampleBatchHref(draftId) as Href)}
    />
  );

  /*
    One of several shops in a multi-shop order: every card below is this
    group's own — its progress, rider, action and money — and this is the way
    to the others (gridgo-api#117).
  */
  const basketGroups = order.basketId ? (
    <BasketGroupsCard
      order={order}
      basket={basket}
      onSelect={(groupOrderId) => router.setParams({ id: groupOrderId })}
    />
  ) : null;

  /*
    The latest thing that happened leads, and opens onto the whole story with
    the shop's photos (gridgo-client#129). The one-line wait is said here only
    when nothing below is already saying it: an action zone owns its
    instruction, and so does the card explaining a payment being checked. A
    closed job tells its own story in the card under this.
  */
  // The live tracker (83C6494A): who took each step, the press count and the ready time.
  const liveTracker = trackerOf(order);
  // A paused job has nothing moving to track (UX review C-24): its decision leads instead.
  // The order's own state says so too, whatever the payment record's shape (prodqa 1206).
  // So does a first payment due again after Operations refused it (dev run, 6 Dec).
  const firstPaymentChecking = order.state === "initial_payment_review" ? "downpayment" : underReview;
  const trackable = trackerOffered(liveTracker, {
    paused: shopDecision,
    paymentUnderReview: firstPaymentChecking,
    firstPaymentRejected: firstPaymentDueAfterRejection(order),
  });
  const latestProgress = (
    <LatestProgressCard
      order={order}
      onTrack={trackable ? () => router.push({ pathname: "/order/tracker", params: { id: order.id } }) : undefined}
      note={
        !nextAction && !underReview && !finished && !shopDecision && !groupStopped && !reviewWait && !changeView && actionZone !== "express_receipt"
          ? (waitingOn ?? "This job is in progress.")
          : null
      }
    />
  );

  /* A settled, refused or withdrawn refund stays on the job's record. */
  const refundRecord =
    existingRefund && actionZone !== "refund" ? (
      <RefundOrderCard refund={existingRefund} order={order} onOpen={openRefund} />
    ) : null;

  /* One action zone at a time — the single yellow control lives here. */
  // The pin card draws itself (below the progress docket); here it only takes the yellow.
  const fileChange = fileChangeEntry(order);
  const actionZoneView = actionZone && actionZone !== "pin" ? (
    <Animated.View
      key={`${order.state}:${actionZone}:${recovery?.kind ?? reschedule?.kind ?? changeView?.kind ?? ""}`}
      entering={reducedMotion || actionZone === "rate" ? undefined : FadeIn.duration(200)}
    >
      {actionZone === "cash" ? (
        <CashOrderCard order={order} detail={cashDetail} onRetry={() => void load()}
          onRepay={() => router.push({ pathname: "/order/cash-repayment", params: { orderId: order.id } })} />
      ) : actionZone === "refund" && existingRefund ? (
        <RefundOrderCard refund={existingRefund} order={order} onOpen={openRefund} />
      ) : actionZone === "voucher_cash" && cashBlocked ? (
        <VoucherCashBlockedCard order={order} blocked={cashBlocked} onChanged={() => void load()} />
      ) : actionZone === "recovery" && recovery ? (
        <ShopRecoveryCard order={order} view={recovery} onChanged={() => void load()} />
      ) : actionZone === "reschedule" && reschedule ? (
        <RescheduleCard order={order} view={reschedule} onChanged={() => void load()} />
      ) : actionZone === "change" && changeView ? (
        <ChangeRequestCard
          order={order}
          view={changeView}
          primary={changeNeedsClient(order)}
          onChanged={() => void load()}
        />
      ) : actionZone === "proof" ? (
        <ProofDecision
          order={order}
          family={family}
          unit={unit}
          materialLabel={materialLabel}
          finishLabel={finishLabel}
          onUpdated={applyOrderUpdate}
        />
      ) : actionZone === "correction" ? (
        <CorrectionCard
          order={order}
          onUpdated={applyOrderUpdate}
          onOpen={(href) => router.push(href)}
        />
      ) : actionZone === "express_receipt" && expressPay ? (
        <ReceiptRejectedCard
          order={order}
          entry={expressPay}
          // One receipt destination: back to the Express screen when it is underneath.
          onSend={() =>
            from === "express" && router.canGoBack()
              ? router.back()
              : router.push({ pathname: "/express/order/[id]", params: { id: order.id, receipt: "1", from: "order" } })
          }
          onMessage={() => router.push("/chat")}
        />
      ) : actionZone === "pay" && payable ? (
        <PaymentPanel
          order={order}
          installment={payable}
          basket={basket}
          onSubmitted={applyOrderUpdate}
        />
      ) : actionZone === "review" && underReview ? (
        <PaymentUnderReviewCard order={order} installment={underReview} basket={basket} />
      ) : actionZone === "rate" ? (
        /*
          The last thing asked, and only once. It sits in the same one action
          zone as everything else so a finished job still has exactly one
          thing to do — a rating prompt bolted on beside a payment panel would
          be the screen's second yellow control.
        */
        <View className="gg-card gap-3 p-4">
          <View className="flex-row items-center gap-2">
            <RatingStar size={28} filled />
            <Text className="flex-1 text-h3 text-text-primary">Print rating</Text>
          </View>
          <Text className="text-body text-text-secondary">Quality, speed and value</Text>
          <PrimaryButton
            label="Rate this order"
            onPress={() =>
              router.push({ pathname: "/order/rate", params: { orderId: order.id } })
            }
          />
        </View>
      ) : (
        <IssueWindowCard
          order={order}
          onUpdated={applyOrderUpdate}
          onRefresh={() => void load()}
          onReported={() => scroller.current?.scrollTo?.({ y: Math.max(0, statusTop - 8), animated: false })}
        />
      )}
    </Animated.View>
  ) : null;

  /*
    The post-order survey, under whatever the job still asks. It only takes
    the yellow when nothing above it has.
  */
  const survey = mayHaveSurvey(user, order) ? (
    <SurveyCard orderId={order.id} primary={!actionZone} />
  ) : null;

  /* The delivery acknowledgement receipt, once the rider has issued it at the door. */
  const ackReceiptEntry = readsAcknowledgementReceipt(order) ? (
    <AcknowledgementReceiptEntry
      order={order}
      receipt={ackReceipt}
      onOpen={() =>
        router.push({ pathname: "/order/acknowledgement-receipt", params: { orderId: order.id } })
      }
      onRetry={() => void load()}
    />
  ) : null;

  /* A call the client missed, with the way to call back, ahead of the map it is about. */
  const missedCalls = orderHasCalls(order) ? <MissedCallNotice order={order} /> : null;

  /*
    Each Details section keeps its summary visible when folded.
  */
  const record = (
    <View className="gg-card-flush">
      <FoldSection
        section="specifications"
        title="Specifications"
        summary={specificationsSummary(order, unit)}
      >
        {order.productionItems?.length ? (
          <>
            <ProductionSpecifications order={order} taxonomy={taxonomy} bare showLinks={false} />
            <CoverSpineRecord items={order.productionItems} bare />
            <ExactColoursRecord items={order.productionItems} bare />
          </>
        ) : (
          <>
            <SpecRow label="Quantity" value={describeQuantity(order.quantity, unit)} />
            <SpecRow label="Size" value={order.size || "—"} />
            {/* Resolved through the taxonomy: an order can carry a code
                rather than a name, and `hem_grommet` is not a finish a
                client recognises. */}
            <SpecRow label="Material" value={materialLabel} />
            {finishLabel ? <SpecRow label="Finish" value={finishLabel} /> : null}
          </>
        )}
        {/* A note from before notes were per item rides on the order itself. */}
        {order.specialInstructions?.trim() ? (
          <NoteRow
            label="Special instructions"
            text={order.specialInstructions}
            readAt={order.specialInstructionsAcknowledgement?.at ?? null}
          />
        ) : null}
        <View className="mt-2 rounded-field bg-surface-variant px-3 py-1">
          <SpecRow label="Deadline" value={formatDeadline(order.deadline)} />
          {/* A collected job is not going to the address they shopped with.
              Naming that address here is how a client ends up waiting at home
              for something sitting on our counter. */}
          {!cashDebt && collectsAtOffice(order) ? (
            <SpecRow label="Collect at" value="GRIDGO Office" />
          ) : !cashDebt && collectsAtShop(order) ? (
            // An Express pickup is collected where it was printed, never at the office.
            <SpecRow label="Collect at" value={order.shopName?.trim() || "The print shop"} />
          ) : (
            <SpecRow label="Deliver to" value={order.address || "—"} />
          )}
          {order.zone?.trim() ? <SpecRow label="Area" value={zoneName(zones, order.zone)} /> : null}
        </View>
        {finishLine || order.promiseBy || order.scheduling?.readyBy || readyEarlyLabel(order) ? (
          <View className="pt-3">
            {finishLine ? (
              <Text className="text-body text-text-primary" testID="order-finished-at">{finishLine.label}</Text>
            ) : (
              <ReadyTime
                promiseBy={order.promiseBy ?? order.scheduling?.readyBy}
                early={readyEarlyLabel(order)}
                showNearLine={order.state !== "production"}
              />
            )}
          </View>
        ) : null}
        <ChangeHistory order={order} />
      </FoldSection>

      <FoldSection
        section="artwork"
        title="Files & links"
        summary={artworkSummary({
          files: artworkFiles.length,
          links: designLinks.length,
        })}
        divided
      >
        {/* The Status preview only covers one file. Load the full list on demand. */}
        {artworkFiles.length || !designLinks.length ? (
          <ArtworkPanel order={order} refunds={refunds}>{designLinkRows}</ArtworkPanel>
        ) : designLinkRows}
      </FoldSection>

      <FoldSection
        section="payment"
        title="Payment details"
        summary={paymentSummary(order)}
        divided
      >
        <MoneyDetails
          order={order}
          onOpenReceipt={() =>
            router.push({ pathname: "/order/receipt", params: { orderId: order.id, from: "order" } })
          }
          onOpenPhysicalInvoice={() =>
            router.push({ pathname: "/order/physical-invoice", params: { orderId: order.id } })
          }
        />
      </FoldSection>

      {/* What the client approved, kept as evidence (gridgo-client#248). */}
      {order.approvalProof && approvalSummary ? (
        <FoldSection section="approval" title="Approval record" summary={approvalSummary} divided>
          <ApprovalRecordSummary
            orderId={order.id}
            proof={order.approvalProof}
            onOpen={() => router.push({ pathname: "/order/approval", params: { orderId: order.id } })}
          />
        </FoldSection>
      ) : null}
    </View>
  );

  /*
    A refund deadline also stays visible in Status.
  */
  const refundOffered = refund?.kind === "eligible" && !shopDecision;
  const helpRows = (
    <View className="gap-3">
      <View className="gg-card-flush">
        {shopChatEntryShown ? (
          <>
            <ShopChatRow orderId={order.id} chat={shopChatEntryShown} onPress={() => router.push(shopChatRoute(order.id))} />
            <View className="gg-divider" />
          </>
        ) : null}
        {deliveredChat ? (
          <>
            <DeliveryChatRow chat={deliveredChat} onPress={openRiderChat} />
            <View className="gg-divider" />
          </>
        ) : null}
        <OrderHelpRow
          icon={<QuickActionIcon name="chat" size={36} disabled={false} />}
          title="Message GRIDGO"
          accessibilityLabel="Message GRIDGO about this order"
          detail={reference ? "Your draft will include the order number." : "Ask Operations about your order."}
          onPress={openChat}
        />
      </View>
      {refundOffered ? (
        <View className="gg-card-flush">
          <RefundEntryRow
            entry={refund}
            onRequest={() => router.push({ pathname: "/order/refund-request", params: { orderId: order.id } })}
          />
        </View>
      ) : null}
    </View>
  );

  const status = received ? (
    <>
      {/* The check window and its countdown, or the job complete once it has closed. */}
      {finished ? <JobCompleteCard order={order} paidComplaint={paidComplaint} compact /> : null}
      {actionZone === "issue" ? actionZoneView : null}

      {/* The rating: the shop's, once the window has closed, then GRIDGO's survey. */}
      {actionZone === "rate" ? actionZoneView : null}
      {finished && order.rated ? <RatedNote /> : null}
      {survey}

      {ackReceiptEntry}
    </>
  ) : (
    <>
      {basketGroups}

      {latestProgress}
      {!finishLine && !shopDecision && !groupStopped ? (
        <ReadyTime
          promiseBy={order.promiseBy ?? order.scheduling?.readyBy}
          showExplanation={false}
          showNearLine={false}
        />
      ) : null}

      {reviewWait && !order.refundHold && !shopDecision ? (
        <ReviewScheduleCard
          view={reviewWait}
          variant="order"
          hours={openingHoursLines(platformSettings)}
          closures={reviewWait.delayed ? upcomingClosures(platformSettings?.operatingHours) : []}
        />
      ) : null}

      <DropoffConfirmationCard key={order.id} order={order} onUpdated={applyOrderUpdate} onRefresh={() => void load()} />

      {/* Where the rider goes, asked once production finishes (report 6C8DE953). */}
      <DeliveryPinCard
        key={`pin:${order.id}`}
        order={order}
        primary={actionZone === "pin"}
        showMap={!delivering}
        onChangePin={() =>
          router.push({ pathname: "/order/delivery-pin", params: { orderId: order.id } })
        }
        onUpdated={(deliveryPin) => {
          applyOrderUpdate({ ...order, deliveryPin });
          // An applied change also moves the address and the delivery money.
          void load();
        }}
        onRefresh={() => void load()}
      />

      {finished ? <JobCompleteCard order={order} paidComplaint={paidComplaint} /> : null}

      {refundRecord}

      {fileChange ? (
        <View className="gg-card gap-2">
          <Text className="text-body-lg font-medium text-text-primary">File change in progress</Text>
          <Text className="text-body text-text-secondary">{fileChange.line}</Text>
          <SecondaryButton label={fileChange.action} onPress={() => router.push({
            pathname: "/express/order/[id]", params: { id: order.id },
          })} />
        </View>
      ) : actionZoneView}
      {isCashOrder(order) && !cashDebt ? <CashOrderCard order={order} detail={cashDetail} /> : null}

      {survey}

      {/*
        Two different endings, two different things to show.

        A delivery is watched: the rider is coming to them, so the map is
        theirs, and it stays open — it is the latest progress, live. A
        collected job is fetched: the rider only moves it between two of
        GRIDGO's own places, and what the client needs is not a route but an
        address and the word that it has arrived.
      */}
      {/*
        With the handover switch on, both endings carry a credential: the
        hub's QR and code, or the code read to the rider. An order made
        ready before the switch has none and keeps the old counter card.
      */}
      {missedCalls}
      {!cashDebt && handover === "error" && handoverKind(order) ? (
        <View className="gg-card gap-3">
          <Text className="text-body-lg font-medium text-text-primary">
            {handoverKind(order) === "hub" ? "Your claim code did not load" : "Your handover code did not load"}
          </Text>
          <Text className="text-body text-text-secondary">
            {handoverKind(order) === "hub"
              ? "You need it to collect this order. Check your connection and try again."
              : "You need it to check the rider's code before you accept the order. Check your connection and try again."}
          </Text>
          <SecondaryButton label="Try again" onPress={() => void load()} />
        </View>
      ) : null}
      {!cashDebt && collectsAtOffice(order) ? (
        isAwaitingCollectionState(order.state) ? (
          handover !== "error" && isHubHandover(handover) ? (
            <HubClaimCard order={order} handover={handover} onChanged={() => void load()} />
          ) : handover === "error" ? null : (
            <PickupCounterCard order={order} />
          )
        ) : null
      ) : null}

      {/*
        The other place the ask earns itself: a job that is waiting on
        Operations, a supplier or a rider, with nothing for the client to do
        but wonder when they will hear. When there *is* an action here the
        screen belongs to it, so nothing is offered.
      */}
      {!nextAction && !finished ? <PushEnableCard /> : null}

      {ackReceiptEntry}
    </>
  );

  const content = (
    <View className={delivering ? "gap-3" : "gg-page gap-3 pb-12 pt-2"}>
      {/* Keep the handover code visible even when checking files or contacting support. */}
      {delivering && handover && handover !== "error" ? (
        <DeliveryHandoverCard orderId={order.id} handover={handover} />
      ) : null}
      {heading}
      <OrderTabs
        selected={tab}
        onSelect={setTab}
        received={received}
        unread={Boolean(shopChatEntryShown && unreadShopChat)}
        helpHint={helpSummary({
          refundUntil: refundOffered ? refund.deadlineAt : null,
          refund: refundOffered,
          riderChat: Boolean(deliveredChat),
          shopChat: Boolean(shopChatEntryShown),
        })}
      />
      {/* Switching tabs must not discard a payment, issue or correction in progress. */}
      <View
        className="gap-3"
        style={tab === "Status" ? undefined : { display: "none" }}
        onLayout={({ nativeEvent }) => setStatusTop(nativeEvent.layout.y)}
      >
        {request && !shopDecision && !cashDebt && !order.refundHold && (finished || order.state === "awaiting_collection" || order.state === "production") &&
          <OrderSummary order={order} request={request} otp={handover !== "error" && isHubHandover(handover) ? handover.otp : undefined} />}
        <OrderNotices order={order} />
        {sampleLink}
        {refundOffered && refund.deadlineAt && !reportRequested ? (
          <Pressable
            accessibilityRole="button"
            className="gg-touch flex-row items-center gap-2"
            onPress={() => setTab("Help")}
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <Text className="flex-1 text-body font-medium text-text-primary">
              Refunds until {formatDeadline(refund.deadlineAt)}
            </Text>
            <ChevronRight size={18} color={colors.textSecondary} aria-hidden />
          </Pressable>
        ) : null}
        {status}
      </View>
      {tab === "Details" ? (
        <>
          {received ? (
            <>
              {basketGroups}
              {latestProgress}
              {refundRecord}
              {missedCalls}
            </>
          ) : null}
          {record}
        </>
      ) : null}
      {tab === "Help" ? helpRows : null}
    </View>
  );

  if (delivering) {
    return (
      <DeliveryTrackingScreen
        order={order}
        overlay={headerEscape}
        nextAction={nextAction?.title ?? null}
        onOpenChat={openRiderChat}
        showCall={callWindowOpen(order)}
        onOrderChanged={reloadOrder}
      >
        {content}
      </DeliveryTrackingScreen>
    );
  }

  return (
    /*
      Two text inputs live inside this scroll: the payment reference in the
      action zone, and the description on an issue report. FormScreen keeps the
      caret above the keyboard for both.
    */
    <FormScreen scrollRef={scroller} overScrollMode="never" overlay={headerEscape}>{content}</FormScreen>
  );
}

/**
 * A rated job's rating slot: said once, quietly, so the received view still
 * answers "did I rate this?" without a control that has nothing left to do.
 */
function RatedNote() {
  return (
    <View className="flex-row items-center gap-2 px-1" accessible accessibilityRole="text">
      <RatingStar size={22} filled />
      <Text className="flex-1 text-body font-medium text-text-primary">You rated this order</Text>
    </View>
  );
}

/**
 * What this job costs, and how much of it is settled — the Payment details
 * section's body.
 *
 * Two shapes, because there are two truths. Before a supplier accepts there is
 * no exact price, so it shows the platform's range and says why delivery is
 * missing from it. After acceptance it shows the receipt's own figures:
 * Printing with GRIDGO's charge already inside it, then delivery, then total.
 * The service-fee row names the rate and shows no peso amount, because the
 * amount is not a second charge — see `lib/serviceFee.ts`.
 */
function MoneyDetails({
  order,
  onOpenReceipt,
  onOpenPhysicalInvoice,
}: {
  order: api.Order;
  onOpenReceipt: () => void;
  onOpenPhysicalInvoice: () => void;
}) {
  const total = orderTotalMinor(order);
  const range = order.priceRange;
  // Above the early return: a hook after it is skipped while the total is
  // unknown and then called once it lands, which React refuses.
  const settings = usePlatformSettings((state) => state.settings);

  if (total == null) {
    return (
      <View className="gap-3 pt-1">
        <View className="flex-row flex-wrap items-baseline justify-between gap-x-4">
          <Text className="text-body-lg text-text-secondary">Estimated print</Text>
          <Text className="text-h3 text-text-primary">
            {range ? formatPriceRange(range.subtotalMinMinor, range.subtotalMaxMinor) : "—"}
          </Text>
        </View>
        <Text className="text-body text-text-secondary">
          {order.fulfillmentMode === "delivery"
            ? "The final price includes delivery by distance once a shop accepts. Nothing is due yet."
            : "A shop confirms the price when it accepts. Nothing is due yet."}
        </Text>
      </View>
    );
  }

  const blockedLine = voucherCashBlockedLine(order);
  const cash = blockedLine ? null : cashOrderLine(order);
  const cashAmount = cashCheckoutAmount(order);
  const downpayment = cash || blockedLine ? undefined : paymentInstallment(order, "downpayment");
  // A paid-in-full order has no balance step: its `not_required` row is not
  // something the client owes, so it is not drawn at all.
  const balance = cash || blockedLine || paysInFull(order) ? undefined : paymentInstallment(order, "balance");
  const showFee = showsServiceFee(order) && serviceFeeVisibleToClient(settings);
  const physicalInvoice = physicalInvoiceEntry(order, physicalInvoiceRequestsEnabled(settings));
  // The saved total less the saved fulfilment charge: both GRIDGO's figures.
  const printing = orderPrintingMinor(order);
  // A pick-up order chosen before matching carries the hub's fee in the
  // delivery slot. Zero (today's setting) still reads as nothing to pay.
  // The one pin change moves delivery after checkout; the checkout figures stay as they were.
  const pinChange =
    order.deliveryPin?.change?.status === "applied" && order.deliveryPin.change.feeDifferenceMinor !== 0
      ? order.deliveryPin.change
      : null;
  const checkoutTotal = order.totalMinor ?? total;
  // Approved changes the client paid for by QR, on top of checkout (report F9FCD485).
  const changes = paidChanges(order);
  // An Express order names GRIDGO's fee whatever the switch says (7AF18935); a regular order does not change.
  // Its snapshot may already carry the paid changes: then they are listed, never added twice.
  const express = expressOrderPrinting(
    order,
    printing,
    changes.reduce((sum, change) => sum + change.totalMinor, 0),
  );
  const changesInside = (express?.includesChangesMinor ?? 0) > 0;
  const moves = shopMoveLines(order);
  const pickupFee =
    order.fulfillmentMode === "pickup" && (order.deliveryFeeMinor ?? 0) > 0
      ? (order.deliveryFeeMinor as number)
      : null;

  // An Express shop's lower price (gridgo-api#570): the figures below are already GRIDGO's new ones.
  const lowered = latestLowered(priceChangesOf(order));

  return (
    <View className="gap-3">
      {lowered ? (
        <Text className="text-body font-bold text-text-primary" testID="price-lowered-line">
          {loweredTotalLine(lowered)}
        </Text>
      ) : null}
      <View>
        {express ? (
          <>
            <SpecRow label="Printing" value={formatPhp(express.printingMinor)} />
            {express.extrasMinor > 0 ? <SpecRow label="Extras" value={formatPhp(express.extrasMinor)} /> : null}
            <ServiceFeeRow label={EXPRESS_SERVICE_FEE_LABEL} amountMinor={express.feeMinor} rateBps={null} showInfoIcon />
          </>
        ) : (
          <SpecRow label="Printing" value={printing != null ? formatPhp(printing) : "—"} />
        )}
        <OrganizationDiscountRow source={order} />
        <MemberPerkRow source={order} label={order.basketId ? MEMBER_PERK_LABEL : undefined} />
        {/* On one part of a multi-shop order this is that part's share of the one voucher. */}
        <VoucherDiscountRow source={order} label={order.basketId ? VOUCHER_SHARE_LABEL : VOUCHER_LABEL} />
        <SpecRow
          label={pickupFee ? "Pick-up fee" : "Delivery"}
          value={
            pickupFee
              ? formatPhp(pickupFee)
              : order.fulfillmentMode === "pickup"
                ? "None — you collect"
                : order.deliveryFeeMinor != null
                  ? formatPhp(order.deliveryFeeMinor)
                  : "—"
          }
        />
        {pinChange ? (
          <SpecRow
            whole
            label={pinChange.feeDifferenceMinor > 0 ? "New pin · paid by QR" : "New pin · delivery-fee credit"}
            value={`${pinChange.feeDifferenceMinor > 0 ? "+" : "−"}${formatPhp(Math.abs(pinChange.feeDifferenceMinor))}`}
          />
        ) : null}
        {changes.map((change) => {
          const label = isShopMoveTopUp(order, change.id)
            ? "New shop · rest paid by QR"
            : `Change${changeItemName(order, change.lineItemId) ? ` to ${changeItemName(order, change.lineItemId)}` : ""} · paid by QR`;
          // Already inside Printing and the fee above: said once, not added again.
          return changesInside ? (
            <Text key={change.id} className="text-caption text-text-muted">
              {`${label}: ${formatPhp(change.totalMinor)}, already in Printing and the fee above.`}
            </Text>
          ) : (
            <SpecRow whole key={change.id} label={label} value={`+${formatPhp(change.totalMinor)}`} />
          );
        })}
        {showFee && !express ? (
          <ServiceFeeRow explainOnly rateBps={order.serviceFeeRateBps ?? null} />
        ) : null}
        <View className="mt-1 flex-row flex-wrap items-baseline justify-between gap-x-3 border-t border-outline pt-3">
          <Text className="text-body-lg font-bold text-text-primary">Total</Text>
          <Text className="ml-auto text-h3 font-bold text-text-primary">{formatPhp(total)}</Text>
        </View>
        {pinChange ? (
          <Text className="text-caption text-text-muted">
            {appliedChangeLine(pinChange)}. The checkout total was {formatPhp(checkoutTotal)}. See receipt.
          </Text>
        ) : changes.length ? (
          <Text className="text-caption text-text-muted">
            The checkout total was {formatPhp(checkoutTotal)}. See receipt.
          </Text>
        ) : null}
        {/* A move to another shop leaves the committed total alone (gridgo-api#225). */}
        {moves.map((line) => (
          <Text key={line} className="text-caption text-text-muted">{line}</Text>
        ))}
      </View>
      {blockedLine || cash || downpayment || balance ? (
        <View className="rounded-field bg-surface-variant px-3 py-1">
          {/* Cannot be paid in cash: no installment, no cash line, nothing that reads as owed. */}
          {blockedLine ? (
            <>
              <SpecRow label="Payment" value={VOUCHER_CASH_BLOCKED_TITLE} />
              <Text className="pb-1 text-body text-text-secondary" testID="payment-cash-blocked">{blockedLine}</Text>
            </>
          ) : null}
          {cash && cashAmount ? (
            <SpecRow whole label={cash} value={cashAmount} />
          ) : cash ? (
            <Text className="text-body text-text-secondary">{cash}</Text>
          ) : null}
          {downpayment ? (
            <SpecRow
              label={isInstallmentSubmitted(downpayment) && paysInFull(order)
                ? "Payment · Being checked"
                : `${installmentLabel("downpayment", order)} · ${installmentStatusLabel(downpayment.status)}`}
              value={downpayment.amountMinor != null ? formatPhp(downpayment.amountMinor) : "—"}
            />
          ) : null}
          {balance ? (
            <SpecRow
              label={
                order.unpaidBalanceCancelled && balance.status !== "confirmed"
                  ? "Balance · Not owed after refund"
                  : `Balance · ${installmentStatusLabel(balance.status)}`
              }
              value={balance.amountMinor != null ? formatPhp(balance.amountMinor) : "—"}
            />
          ) : null}
        </View>
      ) : null}
      <SecondaryButton label="View receipt" onPress={onOpenReceipt} />
      {physicalInvoice ? (
        <SecondaryButton label={physicalInvoice.label} onPress={onOpenPhysicalInvoice} />
      ) : null}
    </View>
  );
}
