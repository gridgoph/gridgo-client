import { SecondaryButton } from "@/components/SecondaryButton";
import { PrimaryButton } from "@/components/PrimaryButton";
import { CartBigOrderNotice } from "@/components/BigOrderNotice";
import { CashCheckoutChoice, CashCheckoutNote } from "@/components/CashCheckoutChoice";
import { cashCheckoutChoice, cashDebtOutstanding } from "@/lib/cash";
import { useSession } from "@/store/session";
import { documentPagesSummary } from "@/lib/documentPages";
import {
  colourAwaitsPriceCheck,
  colourBlocksCheckout,
  colourRefusalOf,
  colourSummary,
  linePageCount,
  linePricedByColour,
  oneColourWarning,
  quantityUnit,
  sheetsLine,
} from "@/lib/colourPricing";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { usePhotoLinkRefresh } from "@/hooks/usePhotoLinkRefresh";
import { ChevronRight, Info, MapPin, Minus, Plus, QrCode, Trash2 } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Linking, Text, type TextInput, View, type LayoutChangeEvent } from "react-native";
import { Pressable } from "@/components/Pressable";
import { useFocusEffect, useRouter } from "expo-router";

import { CheckoutApproval } from "@/components/approval/CheckoutApproval";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DeliveryZonesHelp } from "@/components/DeliveryZonesHelp";
import { EmptyCheckout } from "@/components/EmptyCheckout";
import { HubPickupPanel } from "@/components/HubPickupPanel";
import { CheckoutMemberPerk } from "@/components/CheckoutMemberPerk";
import { CheckoutVoucher } from "@/components/CheckoutVoucher";
import { MemberPerkNote, MemberPerkRow } from "@/components/MemberParts";
import { OrganizationDiscountRow, OrganizationSavingsNote } from "@/components/OrganizationDiscount";
import { OrderDisclosure } from "@/components/OrderDisclosure";
import { VoucherCoveredPayment } from "@/components/VoucherCoveredPayment";
import { VoucherDiscountRow } from "@/components/VoucherDiscountRow";
import { ErrorState } from "@/components/ErrorState";
import { FormScreen } from "@/components/FormScreen";
import { PrintSticker } from "@/components/PrintSticker";
import { TabSticker } from "@/components/TabSticker";
import { paymentQrFromSettings, QrPaySheet } from "@/components/QrPaySheet";
import { PaymentProofRow } from "@/components/PaymentProofRow";
import { FormField } from "@/components/form/FormField";
import { TextField } from "@/components/form/TextField";
import { SamplePhoto } from "@/components/SamplePhoto";
import { DeliverSeparatelyChoice } from "@/components/DeliverSeparatelyChoice";
import { ShopGroupSection } from "@/components/ShopGroupSection";
import { ReadyTime } from "@/components/ReadyTime";
import { ShopHoursLine } from "@/components/ShopHoursLine";
import { ReviewScheduleCard } from "@/components/ReviewScheduleCard";
import { ServiceFeeRow } from "@/components/ServiceFeeRow";
import { SpecRow } from "@/components/SpecRow";
import { StepTrail } from "@/components/StepTrail";
import { SwipeToRemove } from "@/components/SwipeToRemove";
import { TourTarget } from "@/components/TourTarget";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors } from "@/hooks/useTheme";
import { useTourScreen } from "@/hooks/useTourScreen";
import { usePaymentProof } from "@/hooks/usePaymentProof";
import * as api from "@/lib/api";
import { formatPhp, type CartLineRecord } from "@/lib/api";
import {
  basketTotals,
  clientLineAmountMinor,
  lineName,
  lineOptionLabels,
  linesMissingArtwork,
  linesMissingDropoff,
  linesUnpriced,
  printRuns,
  type PrintRun,
} from "@/lib/basket";
import {
  addMoreFromLabel,
  combinedDateLine,
  deliveryChoice,
  deliveryFeeRowLabel,
  groupDeliveryNote,
  groupsHeading,
  lineDeadlineOf,
  isMultiShop,
  MULTI_SHOP_PAYMENT_TITLE,
  multiShopPaymentNote,
  shopGroups,
  SINGLE_GROUP_LABEL,
  type ShopGroupView,
} from "@/lib/basketGroups";
import { noteCheckoutVisit } from "@/lib/checkoutExit";
import { unpricedLineReason } from "@/lib/clientPrice";
import { dayKeyOfDeadline } from "@/lib/deadlineCalendar";
import { lineArtworkLinks, lineArtworkSummary, lineHasArtwork } from "@/lib/designLink";
import { HOME_TAB, holdPlacedReceipt, openReceiptAfterCheckout, receiptFromCheckout, withBasket } from "@/lib/receipt";
import { leaveToTab } from "@/lib/tabReturn";
import { PLACE_HUSH_MS } from "@/lib/receiptPrint";
import { serviceFeeVisibleToClient } from "@/lib/serviceFee";
import { clearOrderFlow, orderFlowNow } from "@/lib/orderFlow";
import {
  artworkRefusalOf,
  blockerLine,
  lineArtworkStatus,
  type LineArtworkStatus,
  fulfilmentModeFor,
  invoiceNote,
  CHECKOUT_PAY_INSTRUCTION,
  PAYMENT_CHOICE_LABEL,
  PAYMENT_DETAILS_SUMMARY,
  PAYMENT_DETAILS_TITLE,
  placeOrderBlockers,
  travelBlurb,
  travelCaveat,
  travelChoiceOf,
  travelLabel,
  TRAVEL_CHOICES,
  type TravelChoice,
} from "@/lib/checkout";
import { lineLayoutSummary, lineNeedsLayout, printLayoutRefusalOf } from "@/lib/printLayout";
import { coverSpineLineSummary, coverSpineRefusalOf, lineMissingCoverSpine } from "@/lib/coverSpine";
import { useCoverSpine } from "@/store/coverSpine";
import {
  CHECKOUT_PLACED_LATE,
  CHECKOUT_UNCONFIRMED,
  checkoutKey,
  isUncertainCheckout,
  PLACED_NOTE_MS,
  reconcileCheckout,
  settleCheckoutKey,
} from "@/lib/checkoutReconcile";
import { userFacingError } from "@/lib/copy";
import { SHOP_PAUSED_LINE, shopHoursView, shopPaused } from "@/lib/shopHours";
import {
  GRIDGO_OFFICE,
  GRIDGO_OFFICE_BLURB,
  GRIDGO_OFFICE_LABEL,
  gridgoOfficeCoordLine,
  gridgoOfficeMapUrl,
} from "@/lib/gridgoOffice";
import {
  isAddProductsListing,
  quantityLine,
  samplePhotoCacheKey,
  samplePhotoUri,
  unitDisplayNoun,
  unitLine,
} from "@/lib/listing";
import { readyByDate, READY_TIME_EXPLANATION } from "@/lib/readyTime";
import { checkoutNoticeView, openingHoursLines, upcomingClosures } from "@/lib/operatingHours";
import { type OrderStepId } from "@/lib/orderSteps";
import { checkPaymentReference, DIGITAL_ONLY_NOTICE, FULL_PAYMENT_PERCENT, paymentPlanNote } from "@/lib/payment";
import {
  OCR_READING,
  OCR_UNREADABLE,
} from "@/lib/receiptOcr";
import { zoneLine } from "@/lib/distanceZone";
import { hubFeeLabel, hubPickupEnabled } from "@/lib/hubPickup";
import { fulfilmentSummary } from "@/lib/requestFulfilment";
import { SAMPLE_BASKET_NOTE, isSampleBasket, lineQuantityFixed, lineSpecsLocked, sampleLineCaption } from "@/lib/sampleFirst";
import { useBasketGroupTarget } from "@/store/basketGroup";
import { ArtworkRightsBox } from "@/components/legal/ArtworkRightsBox";
import { artworkRightsPayload, cartRightsScope, useArtworkRights } from "@/store/artworkRights";
import { useCart } from "@/store/cart";
import { useShopDeliveries } from "@/store/shopDeliveries";
import { usePlatformSettings } from "@/store/platformSettings";
import { NewTotalCheck } from "@/components/NewTotalCheck";
import { ReceiptAmountNote } from "@/components/ReceiptAmountNote";
import { useNewTotals } from "@/store/newTotals";
import { useReceiptAmount } from "@/hooks/useReceiptAmount";
import { CHANGED_WHILE_SENDING, samePayment, useCheckoutPayment } from "@/store/checkoutPayment";
import { useIsApprovedOrganization } from "@/store/organization";
import { useMemberships } from "@/store/memberships";
import { useNotificationNudge } from "@/store/notificationNudge";
import { type CartVoucherChoice, useVouchers } from "@/store/vouchers";
import {
  expectedMemberPerk,
  MEMBER_PERK_CHANGED,
  memberPerkChangedMessage,
  memberPerkOf,
} from "@/lib/memberships";
import { apiErrorCode } from "@/lib/whoPrints";
import { approvedAmounts, CHECKOUT_TOTAL_CHANGED, quoteChanged, receiptIsShort, reviewedBasket, placeErrorLine, type TotalMoved } from "@/lib/totalChanged";
import { VOUCHER_PRICE_UNAVAILABLE, voucherErrorMessage, voucherSettlesUpFront } from "@/lib/vouchers";
import { discountLineLabel } from "@/lib/promotions";
import { artworkSignature, checkKey, useDesignLink } from "@/store/designLink";
import {
  approvalDevice,
  approvalErrorMessage,
  approvalIsStale,
  approvalRefusalCode,
  basketApprovalMethod,
} from "@/lib/approvalProof";
import { liveGeneration } from "@/lib/live";
import { approvalStatus, cartApprovalScope, useApproval } from "@/store/approval";

/**
 * The checkout sheet.
 *
 * Everything the client has chosen, in the order they need to check it: what is
 * being printed, how it travels, where, how it is paid for, and what it comes
 * to. When the job is wanted was asked before matching; this sheet does not
 * ask again. One screen rather than a wizard, because none of these decisions
 * depends on the one before it — a client changing the address should not have
 * to walk back through their basket to do it.
 *
 * The totals here reproduce what checkout will write, from the same settings
 * and the same formulas, so the sheet and the invoice agree. Where GRIDGO
 * cannot yet know a figure — no drop-off, so no distance band — the sheet says
 * so rather than showing a number that will move.
 *
 * Placing the order sends the QR reference and its receipt for the up-front
 * share — the whole total on a paid-in-full plan, 75% on the old one. That is
 * submitted, never taken: no money moves through GRIDGO, Operations matches the
 * reference by hand, and nothing on this sheet may read as paid.
 */
/** How often the basket is read while a page's colour is still being measured. */
const COLOUR_POLL_MS = 4000;

export default function CheckoutScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const reducedMotion = useReducedMotion();

  const cart = useCart((state) => state.cart);
  const cartId = useCart((state) => state.cartId);
  const rightsScope = cartId ? cartRightsScope(cartId) : null;
  const rightsAgreed = useArtworkRights((state) =>
    rightsScope ? state.agreed[rightsScope] === true : false,
  );
  const loading = useCart((state) => state.loading);
  const cartError = useCart((state) => state.error);
  const hydrated = useCart((state) => state.hydrated);
  const cartBusy = useCart((state) => state.busy);
  const changingVoucher = useVouchers((state) => !!cartId && state.changingCartId === cartId);
  const [savingPerk, setSavingPerk] = useState(false);
  const busy = cartBusy || changingVoucher || savingPerk;
  const committing = useRef(false);
  const loadCart = useCart((state) => state.load);
  const autofillDropoff = useCart((state) => state.autofillDropoff);
  const run = useCart((state) => state.run);
  const adopt = useCart((state) => state.adopt);
  const clearCart = useCart((state) => state.clear);

  const [settings, setSettings] = useState<api.PlatformSettings | null>(null);
  const user = useSession((state) => state.user);
  const method = useCheckoutPayment((state) => state.method);
  const chooseMethod = useCheckoutPayment((state) => state.chooseMethod);
  const [cashBarred, setCashBarred] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [referenceTouched, setReferenceTouched] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [placing, setPlacing] = useState(false);
  /** An answer the phone never heard: being looked up, or found placed. */
  const [placeStatus, setPlaceStatus] = useState<"checking" | "placed" | null>(null);
  const [placeFailure, setPlaceError] = useState<string | TotalMoved | null>(null);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [paymentGuide, setPaymentGuide] = useState<{ quote: string; step: "breakdown" | "proof" } | null>(null);
  /** "About paying by QR": the wallets and the plan, folded until asked for. */
  const [payDetailsOpen, setPayDetailsOpen] = useState(false);
  // The line a swipe or a Remove tap has asked about. Nothing leaves the
  // basket until this is answered.
  const [removing, setRemoving] = useState<CartLineRecord | null>(null);
  const scrollRef = useRef<{ scrollTo?: (opts: { y: number; animated?: boolean }) => void }>(null);
  const contentRef = useRef<View>(null);
  const fields = useRef<Partial<Record<"artwork" | "address" | "priceBreakdown" | "proof" | "reference" | "rights" | "approval" | "newTotal", View | null>>>({});
  const referenceInput = useRef<TextInput>(null);
  const reviewY = useRef({
    rights: { y: Infinity, height: 0 },
    approval: { y: Infinity, height: 0 },
  });
  const [visibleReview, setVisibleReview] = useState({ rights: false, approval: false });
  const placedOrder = useRef(false);

  // One funnel visit per time checkout opens. Fixing artwork, the address or a
  // date pushes over this screen and comes back, and is still the same visit.
  useEffect(() => {
    void api.recordFunnel({ kind: "checkout_reached" });
    return () => {
      if (!placedOrder.current) void api.recordFunnel({ kind: "checkout_left" });
    };
  }, []);

  const proof = usePaymentProof(cartId, undefined, undefined, null, null, cart?.version ?? null);
  const setArtworkProblem = useDesignLink((state) => state.setProblem);
  const reference = useCheckoutPayment((state) => state.reference);
  const setReference = useCheckoutPayment((state) => state.setReference);
  const applyOcrReference = useCheckoutPayment((state) => state.applyOcrReference);
  const resetPayment = useCheckoutPayment((state) => state.reset);

  useEffect(() => {
    if (proof.ocr.status !== "filled" || !proof.ocr.reference) return;
    applyOcrReference(proof.ocr.reference);
  }, [proof.ocr, applyOcrReference]);

  const loadSequence = useRef(0);
  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    // The wallet beside the basket: which vouchers could go on it, and
    // whether the one on it is held. GRIDGO's quote already carries its pick.
    void useVouchers.getState().load();
    await loadCart();
    if (sequence !== loadSequence.current) return;
    try {
      const settings = await api.getSettings();
      if (sequence !== loadSequence.current) return;
      setSettings(settings);
      if (settings.cash?.enabled === true) {
        // No account eligibility endpoint yet; the client's own orders expose unpaid debt.
        // A failed read leaves the authoritative checkout refusal in charge.
        void api.listOrders().then((orders) => {
          if (sequence === loadSequence.current) setCashBarred(orders.some(cashDebtOutstanding));
        }).catch(() => undefined);
      }
      // The same charges price every other screen; keep them in step.
      usePlatformSettings.getState().adopt(settings);
      setLoadError(null);
    } catch (e) {
      if (sequence !== loadSequence.current) return;
      setSettings(null);
      setLoadError(
        userFacingError(
          e,
          "GRIDGO could not read its current charges. Your order is safe — try again in a moment.",
        ),
      );
    }
  }, [loadCart]);

  useLiveRefresh(["orders", "catalog", "settings", "carts"], load, { refreshOnFocus: false });

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => { loadSequence.current++; };
    }, [load]),
  );

  // Tells GRIDGO checkout was reached, so a client who leaves without paying
  // can be asked why on a later app open (`lib/checkoutExit.ts`). Fire and
  // forget: it never waits, and a refusal never reaches the screen.
  useFocusEffect(
    useCallback(() => {
      if (cartId) noteCheckoutVisit(cartId);
    }, [cartId]),
  );

  // Each line's sample is a signed link that expires five minutes after the
  // basket was read. Coming back to the app on an old read, or a sample failing
  // on an expired link, reads the basket again — `GET /me/carts/:id` signs the
  // photos afresh — rather than latching "This photo will not load".
  const heldListings = useMemo(() => (cart ? cart.lines.map((line) => line.listing) : null), [cart]);
  const rereadPhotos = useCallback(async () => {
    await loadCart();
    return useCart.getState().cart?.lines.map((line) => line.listing) ?? null;
  }, [loadCart]);
  const onStalePhoto = usePhotoLinkRefresh(heldListings, rereadPhotos);

  const lines = useMemo(() => cart?.lines ?? [], [cart]);
  useTourScreen("checkout", hydrated && lines.length > 0);
  const feeRateBps = settings?.serviceFeeRateBps ?? null;
  const runs = useMemo(() => printRuns(lines, feeRateBps), [lines, feeRateBps]);
  // GRIDGO's own quote for the basket (`cart.clientQuote`): printing, each
  // run's delivery leg and zone, any pick-up fee, the total and the up-front
  // share. The sheet adds nothing up itself. A basket printed by several
  // shops (gridgo-api#117) is quoted paid in full, and is drawn by GRIDGO's
  // own shop groups, each with its own delivery fee.
  const totals = useMemo(() => basketTotals({ cart, settings }), [cart, settings]);
  const multi = isMultiShop(cart);
  // GRIDGO refuses any other line in a sample basket, so nothing offers one.
  const sampleBasket = isSampleBasket(lines);
  const groups = useMemo(() => shopGroups(cart), [cart]);
  // "Deliver separately" (gridgo-api#275): GRIDGO's last refusal, kept by group.
  const deliveryError = useShopDeliveries((state) => state.error);
  const chooseDeliveries = useShopDeliveries((state) => state.choose);
  useEffect(() => () => useShopDeliveries.getState().reset(), []);

  const travel = travelChoiceOf(cart);
  // Chosen before the match (#158): read back here, never asked again.
  const locked = cart?.requestFulfillment ?? null;
  // A line priced by colour has its own reasons for no total yet (still
  // measuring, copies or sets, a page awaiting a price check), said in its
  // own words rather than "no price at this quantity".
  const colourUnready = lines.filter((line) => colourBlocksCheckout(line) && !colourAwaitsPriceCheck(line));
  const colourPriceCheck = lines.filter(colourAwaitsPriceCheck);
  const unpriced = linesUnpriced(lines).filter((line) => !colourBlocksCheckout(line));
  // While GRIDGO measures a page, read the basket until its price lands.
  const colourMeasuring = lines.some((line) => line.colourPricing?.status === "pending");
  useEffect(() => {
    if (!colourMeasuring) return;
    const timer = setInterval(() => void loadCart(), COLOUR_POLL_MS);
    return () => clearInterval(timer);
  }, [colourMeasuring, loadCart]);
  const missingArtwork = linesMissingArtwork(lines);
  // Every design link meets its check before the order can go (#122): a link
  // kept on an earlier visit is checked again here, once per session.
  const linkChecks = useDesignLink((state) => state.checks);
  const artworkProblems = useDesignLink((state) => state.problems);
  const verifyLink = useDesignLink((state) => state.verify);
  const linkKeys = lines.flatMap((line) => lineArtworkLinks(line).map(checkKey)).join("\n");
  useEffect(() => {
    for (const line of useCart.getState().cart?.lines ?? []) {
      for (const link of lineArtworkLinks(line)) void verifyLink(link);
    }
  }, [linkKeys, verifyLink]);
  const artworkStatus = (line: CartLineRecord) => lineArtworkStatus(line, linkChecks, artworkProblems);
  const checkingArtwork = lines.filter((line) => artworkStatus(line)?.kind === "checking");
  const artworkProblem = lines.filter((line) => artworkStatus(line)?.kind === "problem");
  const missingLayout = lines.filter(lineNeedsLayout);
  const missingCoverSpine = lines.filter(lineMissingCoverSpine);
  const itemsNeedingAttention = new Set([
    ...artworkProblem, ...checkingArtwork, ...missingLayout, ...missingCoverSpine,
    ...colourUnready, ...colourPriceCheck, ...unpriced, ...missingArtwork,
  ]);
  const referenceCheck = checkPaymentReference(reference);
  // A whole-order launch voucher that leaves nothing to pay now: GRIDGO
  // settles the first payment with it, so no QR, screenshot or reference is
  // asked for — or sent — and a receipt being read cannot hold the order up.
  const noCash = voucherSettlesUpFront(cart?.clientQuote);
  const cashChoice = cashCheckoutChoice(settings, user, cart, cashBarred);
  const cashSelected = !noCash && cashChoice.eligible && method === "cash";
  const noProof = noCash || cashSelected;
  const ocrReading = !noProof && proof.ocr.status === "reading";
  const shopClosed = lines.filter((line) => shopPaused(line.listing?.shopHours));
  // How GRIDGO wants this basket approved (gridgo-client#248), and whether the
  // client has approved exactly this version of it. Any change to the basket
  // moves its version, so an approval given before it no longer counts.
  const approvalMethod = basketApprovalMethod(cart);
  const approvalScope = cartId ? cartApprovalScope(cartId) : null;
  const reviewedVersion = reviewedBasket(cart, totals);
  const approvalDraft = useApproval((state) => (approvalScope ? state.drafts[approvalScope] : undefined));
  const approvalState = approvalMethod ? approvalStatus(approvalDraft, approvalMethod, reviewedVersion) : "given";
  const receiptMinor = useReceiptAmount(useCheckoutPayment, noProof ? null : proof.state.fileId, totals.downpaymentMinor, showQr);
  const placeError = placeErrorLine(placeFailure, cart?.clientQuote ?? totals);
  const newTotalAsked = useNewTotals((state) => Boolean(cartId && state.asked[cartId]));
  const asksNewTotal = !approvalMethod && newTotalAsked;
  const blockers = placeOrderBlockers({
    receiptShort: !noProof && receiptIsShort(receiptMinor, totals.downpaymentMinor),
    newTotal: asksNewTotal,
    lineCount: lines.length,
    linesShopClosed: shopClosed.length,
    linesUnpriced: unpriced.length,
    linesMissingArtwork: missingArtwork.length,
    linesCheckingArtwork: checkingArtwork.length,
    linesArtworkProblem: artworkProblem.length,
    linesMissingLayout: missingLayout.length,
    linesColourUnready: colourUnready.length,
    linesColourPriceCheck: colourPriceCheck.length,
    linesMissingCoverSpine: missingCoverSpine.length,
    linesMissingDropoff: linesMissingDropoff(cart).length,
    // More than one group: each is printed and delivered for its own date, so
    // GRIDGO needs one on every product (gridgo-client#189).
    missingBasketDate: multi && groups.some((group) => group.deadline == null),
    referenceOk: noProof || ocrReading || referenceCheck.ok,
    hasProof: noProof || Boolean(proof.state.fileId),
    hasSettings: Boolean(settings),
    rightsAgreed,
    approval: approvalMethod && approvalState !== "given" ? approvalMethod : "given",
  });

  /** Every basket change goes through GRIDGO and stores what comes back. */
  const change = async (work: (id: string) => Promise<api.Cart>) => {
    try {
      adopt(await run(work));
      setPlaceError(null);
    } catch (e) {
      setPlaceError(
        userFacingError(e, "GRIDGO could not change your order. Try again in a moment."),
      );
    }
  };

  /*
   * The voucher on this basket (gridgo-api#204). Every change goes through
   * GRIDGO, which answers with the re-priced basket; the wallet is read again
   * after, because applying holds a voucher and removing lets it go.
   */
  const isOrganization = useIsApprovedOrganization();
  const voucherChange = async (choice: CartVoucherChoice) => {
    if (!cartId || busy || placing || committing.current || useCart.getState().busy) return false;
    return useVouchers.getState().changeCartVoucher({
      cartId, choice, adopt,
      current: () => useCart.getState().cartId === cartId && !committing.current,
    });
  };
  // A stale saved choice may disappear entirely from the refreshed quote.
  // In that case the next explicit Place tap must confirm null and zero.
  const stalePerkCart = useRef<string | null>(null);
  const choosePerk = async (membershipId: string | null) => {
    if (!cartId || busy || placing || committing.current || useVouchers.getState().changingCartId === cartId) return;
    const current = () => useCart.getState().cartId === cartId;
    setSavingPerk(true);
    try {
      const result = await api.chooseCartPerk(cartId, membershipId);
      if (!current() || result.cart.id !== cartId) return;
      adopt(result.cart);
      setPlaceError(null);
    } catch (error) {
      if (!current()) return;
      await loadCart();
      if (!current()) return;
      setPlaceError(apiErrorCode(error) === "member_perk_unavailable"
        ? "That perk is no longer available. Check the current discount before paying."
        : "Could not change your member perk. Check the current discount and try again.");
    } finally {
      setSavingPerk(false);
      if (current()) void useVouchers.getState().load();
    }
  };

  const applyVoucher = (voucherId: string) => void voucherChange({ voucherId });
  const removeVoucher = () => void voucherChange(null);
  const applyCode = (code: string) => voucherChange({ code });

  useEffect(() => {
    if (travel !== "delivery" || !cartId || cart?.id !== cartId || cart?.defaultDropoff) return;
    let alive = true;
    void autofillDropoff(() => alive).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [autofillDropoff, cart?.id, cart?.defaultDropoff, cartId, travel]);

  const setTravel = (choice: TravelChoice) =>
    change(async (id) => {
      const cartAfter = await api.setCartFulfilment(id, {
        fulfillmentMode: fulfilmentModeFor(choice),
      });
      // Leaving multi-drop puts every line back on the basket's one address;
      // a hidden per-line drop-off would reappear days later.
      if (choice !== "multi_drop" && cartAfter.lines.some((line) => line.dropoff)) {
        return api.setCartDropoffs(id, {
          lines: cartAfter.lines.map((line) => ({ lineId: line.id, dropoff: null })),
        });
      }
      return cartAfter;
    });

  /**
   * The step trail's destinations from here.
   *
   * Listing and Artwork are per-item, and checkout is looking at a basket
   * rather than one item — so they address the item most recently worked on,
   * which is the one the client just came from. Shop goes back to the board
   * this run started on, or to the start of choosing one when the app has been
   * restarted since.
   */
  const lastLine = lines.at(-1) ?? null;
  const lockedBatch = lastLine != null && lineSpecsLocked(lastLine);

  /**
   * "Add more from Shop A for Fri 12 Oct": the products that group's shop can
   * still make by that date, so the next one rides in the same delivery (#267).
   */
  const addToGroup = (groupId: string, label: string, deadline: string | null) => {
    useBasketGroupTarget.getState().set(groupId, label, deadline);
    router.push("/request/add-more");
  };

  /**
   * A one-shop checkout adds more the same way (report 75DCBF4A): that group's
   * own products, never the category picker. The client has only ever seen
   * "what GRIDGO is printing" here, so the group is "this shop" rather than a
   * letter. An older cart without groups still opens the picker.
   */
  const addToRun = (run: PrintRun) => {
    const group = groups.find((candidate) =>
      candidate.lines.some((line) => run.lines.some((runLine) => runLine.id === line.id)),
    );
    if (group) addToGroup(group.id, SINGLE_GROUP_LABEL, group.deadline);
    else router.push("/request/category");
  };

  /** Move one group's products to another date — or give a "no rush" group one. */
  const changeGroupDate = (group: ShopGroupView) =>
    router.push({
      pathname: "/request/when",
      params: {
        mode: "group",
        lineIds: group.lines.map((line) => line.id).join(","),
        label: group.label,
        ...(group.deadline ? { current: group.deadline } : {}),
        subcategory: group.lines[0]?.listing?.subcategoryCode ?? "",
      },
    });

  // A draft can be opened from Home before any files were attached. Route
  // the trail and the footer to the same unfinished line, even in a basket
  // where the most recently added line already has its artwork.
  const artworkStep = blockers.find((blocker) =>
    blocker === "artwork" || blocker === "artwork_problem" ||
    blocker === "layout" || blocker === "cover_spine",
  );
  const artworkTask = lockedBatch ? null
    : artworkStep === "artwork" ? { line: missingArtwork[0], label: "Add artwork" }
    : artworkStep === "artwork_problem" ? { line: artworkProblem[0], label: "Fix artwork" }
    : artworkStep === "layout" ? { line: missingLayout[0], label: "Choose layout", focus: "layout" }
    : artworkStep === "cover_spine" ? { line: missingCoverSpine[0], label: "Add cover details", focus: "cover" }
    : null;
  const openArtwork = () => {
    const target = artworkTask?.line ?? lastLine;
    if (target) router.push({
      pathname: "/request/artwork",
      params: { lineId: target.id, ...(artworkTask?.focus ? { focus: artworkTask.focus } : {}) },
    });
  };

  const goStep = (step: OrderStepId) => {
    if (step === "shop") {
      const flow = orderFlowNow();
      if (!flow) {
        router.push("/request/category");
        return;
      }
      router.navigate({
        pathname: "/request/match",
        params: { subcategory: flow.subcategoryCode, category: flow.categoryCode },
      });
      return;
    }
    if (!lastLine) return;
    if (step === "listing") {
      router.push({
        pathname: "/request/listing",
        params: { itemId: lastLine.catalogItemId, lineId: lastLine.id },
      });
      return;
    }
    if (step === "artwork") openArtwork();
  };

  /** Confirmed: this line leaves the basket. */
  const confirmRemove = async () => {
    const line = removing;
    setRemoving(null);
    if (!line) return;
    await change((id) => api.removeCartLine(id, line.id));
  };

  const scrollToBlocker = (blocker: (typeof blockers)[number]) => {
    const key =
      blocker === "artwork" ||
      blocker === "price" ||
      blocker === "artwork_problem" ||
      blocker === "layout" ||
      blocker === "colour" ||
      blocker === "colour_price_check" ||
      blocker === "cover_spine" ||
      blocker === "date"
        ? "artwork"
        : blocker === "address"
          ? "address"
          : blocker === "proof" || blocker === "receipt_amount"
            ? "proof"
            : blocker === "reference"
              ? "reference"
              : blocker === "rights"
                ? "rights"
                : blocker === "approval" || blocker === "approval_signature"
                  ? "approval"
                  : blocker === "new_total"
                    ? "newTotal"
                    : null;
    if (!key) return;
    scrollToField(key);
  };

  const scrollToField = (key: keyof typeof fields.current) => {
    const content = contentRef.current;
    if (!content) return;
    fields.current[key]?.measureLayout(content, (_x, y) => {
      scrollRef.current?.scrollTo?.({ y: Math.max(0, y - 12), animated: !reducedMotion });
    }, () => undefined);
  };

  // Back from a receipt Android closed the app on: its box is what they were on.
  const showReturned = proof.returned === true && lines.length > 0 && Boolean(settings || loadError);
  useEffect(() => {
    if (!showReturned) return;
    const timer = setTimeout(() => scrollToField("proof"), 300);
    return () => clearTimeout(timer);
    // `scrollToField` is rebuilt every render; this runs once, when the form is first drawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showReturned]);

  const commit = () => {
    if (ocrReading || placing || busy) return;
    if (travel === "pickup" && !hubPickupEnabled(settings)) {
      setPlaceError("Hub pick-up is currently unavailable for new orders. Choose delivery, or start a new print job to change a locked pick-up choice.");
      return;
    }
    if (blockers.length) {
      if (artworkTask && blockers[0] === artworkStep) {
        openArtwork();
        return;
      }
      // These are ordinary steps in the flow. Navigation does not constitute
      // consent, and reaching them for the first time is not a form error.
      if (reviewStep) {
        scrollToField(reviewStep);
        return;
      }
      if (blockers[0] === "reference") {
        referenceInput.current?.focus();
        setReferenceTouched(true);
      } else {
        setAttempted(true);
        // The line about the changed total stays up otherwise, and says nothing of the box to tick.
        if (blockers[0] === "new_total") setPlaceError(blockerLine("new_total"));
      }
      scrollToBlocker(blockers[0]);
      return;
    }
    void place();
  };

  const place = async () => {
    const proofFileId = proof.state.fileId;
    if (blockers.length || ocrReading || placing || busy || !cartId || (!noProof && !proofFileId)) return;
    if (committing.current || useCart.getState().cartId !== cartId || useVouchers.getState().changingCartId === cartId) return;
    committing.current = true;
    // The same account and the same basket as at the tap, after every wait.
    const owner = liveGeneration();
    const current = () => liveGeneration() === owner && useCart.getState().cartId === cartId;
    const paying = useCheckoutPayment.getState();
    // Once it is an order, another screen's refresh may already have dropped the basket.
    const stillMine = () => liveGeneration() === owner && [cartId, null].includes(useCart.getState().cartId);
    setPlacing(true);
    setPlaceError(null);
    setApprovalError(null);
    try {
      // The version the client approved. Setting the default level below is
      // GRIDGO's own default, not a change to what they approved, so the
      // approval follows the version that write answers with.
      let approvedVersion = cart?.version ?? null;
      // The cart already carries when the job is wanted. Checkout does not
      // ask again. A basket with no level at all is the platform default.
      if (!cart?.serviceLevel) {
        const after = await api.setCartFulfilment(cartId, { serviceLevel: "standard" });
        approvedVersion = after.version;
      }
      // One approval for the basket; GRIDGO records it against every order
      // the basket becomes. A drawn one sends its signature first.
      const approval: api.ApprovalBody | null =
        approvalMethod && approvalScope && approvedVersion != null
          ? {
              accepted: true,
              method: approvalMethod,
              ...(approvalMethod === "drawn"
                ? { signatureFileId: await useApproval.getState().signatureFileId(approvalScope) }
                : {}),
              expectedCartVersion: approvedVersion,
              device: await approvalDevice(),
            }
          : null;
      const artworkRights = await artworkRightsPayload();
      if (!current()) return;
      // What the client agreed to and pays with, as it was at the tap.
      const unchanged = () =>
        rightsScope != null && useArtworkRights.getState().agreed[rightsScope] === true
        && (!approvalMethod || !approvalScope
          || approvalStatus(useApproval.getState().drafts[approvalScope], approvalMethod, reviewedVersion) === "given")
        && samePayment(useCheckoutPayment.getState(), paying)
        && useVouchers.getState().changingCartId !== cartId
        && useCart.getState().cart?.version === cart?.version;
      if (!unchanged()) {
        setPlaceError(CHANGED_WHILE_SENDING);
        return;
      }
      // A shop can change its price, or a voucher or perk run out, between the
      // screen and the tap, and GRIDGO then writes the order at the new price.
      // The client approved and paid the total on screen, so read the basket
      // again and stop if that moved. This is the last thing before the order
      // goes out: everything slow is ready above, and the read is its own. One that is already an order has no quote:
      // checkout answers for it, so a retry after a lost reply still finds it.
      const fresh = await api.getCart(cartId, { fresh: true }).catch(() => null);
      if (!current()) return;
      if (!fresh) {
        setPlaceError(VOUCHER_PRICE_UNAVAILABLE);
        return;
      }
      if (fresh.state !== "checked_out") {
        const now = basketTotals({ cart: fresh, settings });
        const voucherHeld = useVouchers.getState().needsPriceCheck(cartId, cart?.clientQuote);
        if (fresh.id !== cartId || (!fresh.clientQuote && (cart?.clientQuote || voucherHeld))) {
          setPlaceError(VOUCHER_PRICE_UNAVAILABLE);
          return;
        }
        const moved = cart?.clientQuote && fresh.clientQuote
          ? quoteChanged(cart.clientQuote, fresh.clientQuote)
          : now.totalMinor !== totals.totalMinor || now.downpaymentMinor !== totals.downpaymentMinor;
        if (moved) {
          if (memberPerkOf(fresh.clientQuote) !== memberPerkOf(cart?.clientQuote)) stalePerkCart.current = cartId;
          // Asked for again: the approval was for the old amounts.
          if (approvalScope) useApproval.getState().withdraw(approvalScope);
          useNewTotals.getState().ask(cartId);
          adopt(fresh);
          if (voucherHeld) void useVouchers.getState().load();
          setPlaceError({ from: cart?.clientQuote ?? totals, to: fresh.clientQuote ?? now, paidByQr: !noProof });
          return;
        }
      }
      // The read took its time too: the receipt or an approval may have gone meanwhile.
      if (!unchanged()) {
        setPlaceError(CHANGED_WHILE_SENDING);
        return;
      }
      // The order's own notices land while its receipt prints: no chime over the print.
      useNotificationNudge.getState().hush(PLACE_HUSH_MS);
      let placedResult: Awaited<ReturnType<typeof api.checkoutCart>>;
      try {
        placedResult = await api.checkoutCart(
          cartId,
          cashSelected ? { method: "cash" } : noCash || !proofFileId ? null : { reference: reference.trim(), proofFileId },
          // Recorded by GRIDGO against every order this basket becomes.
          artworkRights,
          approval,
          // Only a GRIDGO that quotes member perks is asked to hold one.
          expectedMemberPerk(cart?.clientQuote),
          checkoutKey(cartId),
          cart?.clientQuote?.memberPerkChoices || stalePerkCart.current === cartId
            ? cart?.clientQuote?.memberPerk?.membershipId ?? null : undefined,
          // GRIDGO's own quote only: a total worked out here may round differently.
          approvedAmounts(cart?.clientQuote, { cash: cashSelected }),
        );
      } catch (failure) {
        if (!isUncertainCheckout(failure)) {
          settleCheckoutKey(cartId);
          throw failure;
        }
        // The phone stopped waiting; GRIDGO may still have placed it. Look
        // before saying anything, so nobody orders the same thing twice.
        setPlaceStatus("checking");
        const outcome = await reconcileCheckout(cartId, { proofFileId: noProof ? null : proofFileId }, {}, stillMine);
        if (!stillMine()) {
          setPlaceStatus(null);
          return;
        }
        if (!outcome.placed) {
          setPlaceStatus(null);
          setPlaceError(CHECKOUT_UNCONFIRMED);
          return;
        }
        settleCheckoutKey(cartId);
        setPlaceStatus("placed");
        placedOrder.current = true;
        void api.recordFunnel({ kind: "paid", orderId: outcome.orderId });
        useBasketGroupTarget.getState().clear();
        // The receipt reads its own invoice: nothing is held from a reply the phone never heard.
        // The form stays as the client filled it until the receipt covers it.
        setTimeout(() => {
          if (!stillMine()) {
            setPlaceStatus(null);
            return;
          }
          resetPayment();
          if (approvalScope) useApproval.getState().withdraw(approvalScope);
          clearCart();
          clearOrderFlow();
          openReceiptAfterCheckout(router, outcome.orderId);
        }, PLACED_NOTE_MS);
        return;
      }
      settleCheckoutKey(cartId);
      const { order, invoice, basket } = placedResult;
      if (!stillMine()) return;
      placedOrder.current = true;
      void api.recordFunnel({ kind: "paid", orderId: order.id });
      // A multi-shop basket answers with one combined receipt; its order is
      // the first shop group, which the receipt and its "View order" open.
      // The basket beside it carries each group's date for the slip.
      // The slip says what GRIDGO answered: settled by the voucher, or sent
      // by QR and waiting on Operations.
      const placed = receiptFromCheckout(invoice, order, noProof ? "" : reference);
      holdPlacedReceipt(placed && basket?.groups ? withBasket(placed, basket) : placed);
      // The cart clears before native navigation finishes. Keep a success
      // state on the departing screen instead of inviting another purchase.
      setPlaceStatus("placed");
      resetPayment();
      if (approvalScope) useApproval.getState().withdraw(approvalScope);
      useBasketGroupTarget.getState().clear();
      clearCart();
      clearOrderFlow();
      openReceiptAfterCheckout(router, order.id);
    } catch (e) {
      if (!stillMine()) return;
      if (e instanceof api.ApiError && typeof e.body === "object" && e.body && "error" in e.body) {
        const code = String(e.body.error);
        if (code === "cash_client_barred") setCashBarred(true);
        if (["cash_disabled", "cash_client_barred", "cash_limit_exceeded", "cash_individual_only", "cash_delivery_required"].includes(code)) {
          chooseMethod("qr_manual");
          void load();
        }
      }
      // The perk moved between the screen and the tap: nothing was placed, so
      // GRIDGO's new total is read and shown before anyone pays it.
      if (apiErrorCode(e) === MEMBER_PERK_CHANGED) {
        stalePerkCart.current = cartId;
        const fresh = await api.getCart(cartId, { fresh: true }).catch(() => null);
        if (!current()) return;
        if (approvalScope) useApproval.getState().withdraw(approvalScope);
        useNewTotals.getState().ask(cartId);
        if (fresh) {
          adopt(fresh);
        } else void loadCart();
        void useMemberships.getState().load();
        setPlaceError(memberPerkChangedMessage(fresh?.clientQuote, !noProof && !cashSelected));
        return;
      }
      // The price moved in the last instant and GRIDGO wrote nothing: the same as a moved total found here.
      if (apiErrorCode(e) === CHECKOUT_TOTAL_CHANGED) {
        const fresh = await api.getCart(cartId, { fresh: true }).catch(() => null);
        if (!current()) return;
        if (approvalScope) useApproval.getState().withdraw(approvalScope);
        useNewTotals.getState().ask(cartId);
        if (!fresh) {
          void loadCart();
          setPlaceError(VOUCHER_PRICE_UNAVAILABLE);
          return;
        }
        adopt(fresh);
        setPlaceError({ from: cart?.clientQuote ?? totals, to: fresh.clientQuote ?? basketTotals({ cart: fresh, settings }), paidByQr: !noProof });
        return;
      }
      // The approval was refused: said beside the approval, where the fix is.
      // A basket that changed since it was approved is read again and asked
      // for again, the same as GRIDGO asks.
      const approvalCode = approvalRefusalCode(e);
      if (approvalCode || (e instanceof Error && e.message === "signature_missing")) {
        const message =
          approvalErrorMessage(approvalCode) ??
          "Your signature did not reach GRIDGO. Sign again and place the order once more.";
        if (approvalIsStale(approvalCode) || !approvalCode) {
          if (approvalScope) useApproval.getState().withdraw(approvalScope);
          void loadCart();
        }
        setAttempted(true);
        setApprovalError(message);
        setPlaceError(message);
        scrollToBlocker(approvalMethod === "drawn" ? "approval_signature" : "approval");
        return;
      }
      // The artwork was turned down (#122): the reason belongs on the line
      // and on its Artwork screen, where the fix is, not only in the footer.
      const refusal = e instanceof api.ApiError ? artworkRefusalOf(e.body) : null;
      const refused = refusal?.lineId ? lines.find((line) => line.id === refusal.lineId) : null;
      // The layout is missing, or the shop stopped printing the one chosen:
      // the choice is on the item's Artwork, so that is where this goes.
      const layoutRefusal = e instanceof api.ApiError ? printLayoutRefusalOf(e.body) : null;
      const layoutLine = layoutRefusal ? lines.find((line) => line.id === layoutRefusal.lineId) : null;
      // The cover and spine (gridgo-api docs/HARDBOUND_COVER_API.md): missing
      // while GRIDGO requires it, or its cover page gone from the files, is
      // fixed on the book's Artwork. A form on a product that no longer asks
      // comes off, and the client places the order again.
      const coverRefusal = e instanceof api.ApiError ? coverSpineRefusalOf(e.body) : null;
      // A page priced by colour is not priced yet (gridgo-api
      // docs/COLOUR_PRICING_API.md): the basket is read again so the line
      // shows which page, and the reason is said here.
      const colourRefusal = e instanceof api.ApiError ? colourRefusalOf(e.body) : null;
      if (colourRefusal) {
        void loadCart();
        setAttempted(true);
        const colourLine = lines.find((line) => line.id === colourRefusal.lineId);
        setPlaceError(
          blockerLine(
            colourRefusal.code === "colour_price_check_required" ? "colour_price_check" : "colour",
            colourLine ? lineName(colourLine) : undefined,
          ),
        );
        scrollToBlocker("colour");
        return;
      }
      if (coverRefusal) {
        setAttempted(true);
        if (coverRefusal.code === "cover_spine_not_applicable") {
          const cleared = coverRefusal.lineId ? await useCoverSpine.getState().clear(coverRefusal.lineId) : false;
          setPlaceError(
            cleared
              ? "This product no longer takes cover and spine details, so they were taken off. Check your order and place it again."
              : coverRefusal.message,
          );
          return;
        }
        void loadCart();
        setPlaceError(coverRefusal.message);
        if (coverRefusal.lineId && lines.some((line) => line.id === coverRefusal.lineId)) {
          router.push({ pathname: "/request/artwork", params: { lineId: coverRefusal.lineId, focus: "cover" } });
        }
        return;
      }
      if (layoutRefusal) {
        void loadCart();
        setAttempted(true);
        setPlaceError(userFacingError(e, "Choose how your file sits on the paper first."));
        if (layoutLine) {
          router.push({ pathname: "/request/artwork", params: { lineId: layoutLine.id, focus: "layout" } });
        }
        return;
      }
      if (refusal && refused && refusal.code !== "artwork_check_required") {
        setArtworkProblem(refused.id, {
          code: refusal.code,
          message: refusal.message,
          signature: artworkSignature(refused),
        });
        setAttempted(true);
        scrollToBlocker("artwork_problem");
        setPlaceError(blockerLine("artwork_problem", lineName(refused)));
        return;
      }
      setPlaceError(
        refusal
          ? refusal.message
          : voucherErrorMessage(
              e,
              userFacingError(
                e,
                "GRIDGO could not place your order. Nothing was charged — your order is still here, so try again.",
              ),
            ),
      );
    } finally {
      committing.current = false;
      setPlacing(false);
    }
  };

  // An order on its way: another screen's refresh can find the basket
  // already checked out and drop it while this tap is still waiting for
  // GRIDGO. Keep showing the placement status until the request settles.
  if (lines.length === 0 && (placing || placeStatus)) {
    return (
      <FormScreen>
        <View className="gg-page items-center gap-3 pt-16" accessibilityLiveRegion="polite">
          <PrintSticker name="receipt" size={56} />
          <Text className="text-center text-body-lg font-medium text-text-primary">
            {placeStatus === "placed"
              ? CHECKOUT_PLACED_LATE
              : placeStatus === "checking"
                ? "Checking whether your order went through…"
                : "Placing your order…"}
          </Text>
        </View>
      </FormScreen>
    );
  }

  // Held until the phone has said whether it is carrying a basket at all.
  // A loading empty basket must not paint the Pay sheet: that sheet is what
  // "select cart and it shows then vanishes" was — chrome for an order that
  // has not arrived, then the empty state a tick later.
  const restoring = cartId && !cart && !cartError;
  if (!hydrated || restoring || (loading && lines.length === 0)) {
    return (
      <FormScreen>
        <View className="gg-page flex-row items-center justify-center gap-3 pt-16" accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.textSecondary} />
          <Text className="shrink text-body text-text-secondary">Loading your order…</Text>
        </View>
      </FormScreen>
    );
  }

  // A failed read of a saved basket tells us nothing about its contents.
  if (lines.length === 0 && cartId && cartError) {
    return (
      <FormScreen contentContainerStyle={{ flexGrow: 1 }}>
        <View className="gg-page grow justify-center py-6" accessibilityLiveRegion="polite">
          <ErrorState label="Order unavailable" body={cartError} onRetry={() => void load()} />
        </View>
      </FormScreen>
    );
  }

  if (lines.length === 0) {
    return (
      <EmptyCheckout
        onStart={() => router.replace("/request/category")}
        onHome={() => leaveToTab(router, HOME_TAB)}
      />
    );
  }

  // A shop closed for now is refused whatever else is filled in, so the button
  // is off rather than a tap that only scrolls; the line under it says why.
  const placeLocked = ocrReading || placing || busy || placeStatus === "placed" || shopClosed.length > 0;

  const afterHours = checkoutNoticeView(cart?.checkoutNotice);
  const readyAfterDeadline = (line: CartLineRecord) => {
    const promised = dayKeyOfDeadline(line.promiseBy);
    const requested = dayKeyOfDeadline(lineDeadlineOf(line, cart));
    return !!(promised && requested && promised > requested);
  };
  const lineRow = (line: CartLineRecord) => (
    <LineRow
      key={line.id}
      line={line}
      grouped={multi}
      late={multi && readyAfterDeadline(line)}
      dateInSchedule={lines.length === 1 && !!line.promiseBy && line.promiseBy === afterHours?.readyBy}
      artwork={artworkStatus(line)}
      serviceFeeRateBps={settings?.serviceFeeRateBps ?? null}
      busy={busy}
      onStalePhoto={onStalePhoto}
      onEdit={() =>
        router.push({
          pathname: "/request/listing",
          params: { itemId: line.catalogItemId, lineId: line.id },
        })
      }
      onArtwork={() =>
        router.push({ pathname: "/request/artwork", params: { lineId: line.id } })
      }
      onQuantity={(quantity) =>
        // Copies only. Pages live on measurement, and sending them
        // here would replace a 30-page document with whatever the
        // stepper last showed.
        void change((id) => api.updateCartLine(id, line.id, { quantity }))
      }
      onRemove={() => setRemoving(line)}
    />
  );
  /**
   * One shop's delivery choice: due by its earliest date while its products
   * travel together, and the tick that sends each date on its own.
   */
  const deliveryControl = (group: ShopGroupView) => (
    <DeliverSeparatelyChoice
      choice={deliveryChoice(group, cart)}
      dateLine={(group.shopDeliveryCount ?? 1) > 1 ? null : combinedDateLine(group, cart)}
      busy={busy}
      error={deliveryError?.groupId === group.id ? deliveryError.text : null}
      onChoose={(split) => void chooseDeliveries(group.id, split)}
    />
  );
  const missingShown = attempted || referenceTouched;
  const canGuide = !ocrReading && !placing && placeStatus == null &&
    !(travel === "pickup" && !hubPickupEnabled(settings));
  const nextArtwork = canGuide && blockers[0] === artworkStep ? artworkTask : null;
  const needsPayment = canGuide && blockers[0] === "proof";
  const needsReference = canGuide && blockers[0] === "reference";
  const reviewStep = !canGuide ? null : blockers[0] === "rights" ? "rights"
    : blockers[0] === "approval" || blockers[0] === "approval_signature" ? "approval" : null;
  const reviewing = reviewStep && visibleReview[reviewStep];
  const nextReview = reviewing ? null : reviewStep === "rights" ? "Review print rights"
    : reviewStep === "approval" ? (blockers[0] === "approval_signature" ? "Review & sign" : "Review order") : null;
  // The footer navigates between the quote and the form. Only the form
  // opens the QR and the screenshot picker, including after cancellation.
  const quoteKey = JSON.stringify([cartId, reviewedVersion, totals.totalMinor, totals.downpaymentMinor]);
  const step = paymentGuide?.quote === quoteKey ? paymentGuide.step : null;
  const readyToUpload = needsPayment && step === "proof";
  const FooterButton = readyToUpload ? SecondaryButton : PrimaryButton;
  const uploading = proof.state.phase === "sending";
  const guidePayment = () => {
    const next = step === "breakdown" ? "proof" : "breakdown";
    setPaymentGuide({ quote: quoteKey, step: next });
    scrollToField(next === "proof" ? "proof" : "priceBreakdown");
  };
  const singleFilePrompt = nextArtwork && artworkStep === "artwork" && lines.length === 1;
  const paymentLabel = uploading ? "Uploading…" : step === "breakdown" ? "Go to payment" : "Review total";
  const nextLabel = needsPayment ? paymentLabel : needsReference ? "Check reference" : nextArtwork?.label ?? nextReview;
  const actionLabel = placeStatus === "placed"
    ? "Opening your order…"
    : placeStatus === "checking"
      ? "Checking your order…"
      : placing ? "Placing your order…" : ocrReading ? "Reading…" : nextLabel ?? "Place order";
  const showHint = placeError || (!ocrReading && !reviewStep && !needsReference && !singleFilePrompt && (!needsPayment || missingShown));

  return (
    <FormScreen
      scrollRef={scrollRef}
      onScroll={({ nativeEvent: { contentOffset, layoutMeasurement } }) => {
        const top = contentOffset.y;
        const bottom = top + layoutMeasurement.height;
        // Once the relevant controls are visible the button represents actual
        // placement, disabled until the client has explicitly agreed.
        const inView = (key: "approval" | "rights") => {
          const { y, height } = reviewY.current[key];
          return y + height >= top + 44 && y + Math.min(height, 100) <= bottom;
        };
        const rights = inView("rights");
        const approval = inView("approval");
        if (rights !== visibleReview.rights || approval !== visibleReview.approval) {
          setVisibleReview({ rights, approval });
        }
      }}
      footer={
        <TourTarget
          step="checkout"
          testID="checkout-footer"
          className="border-t border-outline-subtle bg-surface px-4 py-2"
        >
          <View testID="checkout-ticket">
            <View className="flex-row flex-wrap items-center gap-x-3 gap-y-2">
              <Pressable
                onPress={() => leaveToTab(router, HOME_TAB)}
                accessibilityRole="button"
                accessibilityLabel="Go to Home and keep this order"
                className="h-12 w-12 items-center justify-center rounded-pill border border-outline"
                style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
              >
                <TabSticker name="home" focused={false} size={26} />
              </Pressable>
              <View className="max-w-full">
                <Text className="text-caption text-text-secondary">Total</Text>
                <Text className="text-h3 font-bold text-text-primary">
                  {totals.totalMinor == null ? "Not yet" : formatPhp(totals.totalMinor)}
                </Text>
              </View>
              <FooterButton
                label={actionLabel}
                accessibilityLabel={nextArtwork
                  ? `${nextArtwork.label} for ${lineName(nextArtwork.line)}` : nextLabel ?? "Place this order"}
                disabled={placeLocked || Boolean(reviewing) || (needsPayment && uploading)}
                onPress={needsPayment ? guidePayment : commit}
                className="min-w-[136px] flex-1"
              />
            </View>

            {showHint ? (
              <Text
                className="mt-1.5 text-center text-caption"
                style={{
                  color: placeStatus === "placed"
                    ? colors.success
                    : placeStatus === "checking"
                      ? colors.textSecondary
                      : placeError || (missingShown && blockers.length) || shopClosed.length
                        ? colors.error
                        : colors.textSecondary,
                }}
                accessibilityLiveRegion="polite"
              >
                {placeStatus === "placed"
                  ? CHECKOUT_PLACED_LATE
                  : placeStatus === "checking"
                    ? "GRIDGO is taking longer than usual. Checking whether your order went through…"
                    : placeError || (blockers.length
                      ? blockerLine(
                          blockers[0],
                          blockers[0] === "shop_closed"
                            ? shopClosed.length === 1
                              ? lineName(shopClosed[0])
                              : undefined
                            : blockers[0] === "price"
                            ? unpriced.length === 1
                              ? lineName(unpriced[0])
                              : undefined
                            : blockers[0] === "artwork_problem"
                              ? artworkProblem.length === 1
                                ? lineName(artworkProblem[0])
                                : undefined
                              : blockers[0] === "layout"
                                ? missingLayout.length === 1
                                  ? lineName(missingLayout[0])
                                  : undefined
                                : blockers[0] === "colour"
                                  ? colourUnready.length === 1
                                    ? lineName(colourUnready[0])
                                    : undefined
                                  : blockers[0] === "colour_price_check"
                                    ? colourPriceCheck.length === 1
                                      ? lineName(colourPriceCheck[0])
                                      : undefined
                                    : blockers[0] === "cover_spine"
                                      ? missingCoverSpine.length === 1
                                        ? lineName(missingCoverSpine[0])
                                        : undefined
                                      : missingArtwork.length === 1
                                        ? lineName(missingArtwork[0])
                                        : undefined,
                        )
                    : afterHours?.reviewAt
                      ? `GRIDGO checks your file ${afterHours.reviewAt}, before the shop starts.`
                      : "GRIDGO checks your file before the shop starts.")}
              </Text>
            ) : null}
          </View>
        </TourTarget>
      }
      /* Beside the scroll, never inside it — see `FormScreen`'s `overlay`. */
      overlay={
        <>
          <QrPaySheet
            open={showQr}
            onClose={() => setShowQr(false)}
            downpaymentMinor={totals.downpaymentMinor}
            downpaymentPercent={totals.downpaymentPercent}
            imageUrl={paymentQrFromSettings(settings)?.imageUrl ?? null}
          />

          {/*
            Swiping a row does not remove it; it asks. A basket line carries an
            upload and a quantity somebody typed, and a stray thumb on a scrolling
            list is not a good enough reason to lose either.
          */}
          <ConfirmDialog
            visible={Boolean(removing)}
            question={removing ? `Remove ${lineName(removing)}?` : "Remove this item?"}
            body="It comes out of your order. The artwork stays on GRIDGO, so adding it back means picking the options again."
            confirmLabel="Remove"
            cancelLabel="Keep it"
            tone="destructive"
            busy={busy}
            onConfirm={() => void confirmRemove()}
            onCancel={() => setRemoving(null)}
          />
        </>
      }
    >
      {/* Nothing that goes into the order can be changed while it is being placed. */}
      <View ref={contentRef} collapsable={false} pointerEvents={placing ? "none" : "auto"} className="gg-page pb-8 pt-2">
        {/* Where this sits in the run, and the way back to any of it. */}
        <StepTrail
          showCaption={cashSelected}
          paymentMethod={cashSelected ? "cash" : undefined}
          current="pay"
          needsAttention={artworkTask ? "artwork" : undefined}
          onStep={goStep}
          canGo={(step) => !lockedBatch && (step === "shop" || Boolean(lastLine))}
        />

        <View className="mt-2">
          <SectionHeading title="Your order" icon="bag" />
        </View>

        {/* ---- What is being printed ------------------------------------- */}
        <View className="mt-3 gap-3" collapsable={false} ref={(node) => { fields.current.artwork = node; }}>
          {!multi && settings?.bigOrders?.enabled === true ? <CartBigOrderNotice lines={lines} /> : null}
          {multi ? (
            <>
              {/*
                Several parts, one order (gridgo-api#117, gridgo-client#189).
                Each group is one shop GRIDGO matched — named by letter, never
                by who it is — on one date, with its own delivery fee and its
                own way to add more. Soonest date first, so the screen reads
                as what arrives when.
              */}
              <Text className="text-overline text-text-muted">{groupsHeading(groups)}</Text>
              {groups.map((group) => (
                <ShopGroupSection
                  key={group.id}
                  late={group.lines.some(readyAfterDeadline)}
                  needsAttention={group.lines.some((line) => itemsNeedingAttention.has(line) || shopPaused(line.listing?.shopHours))}
                  group={group}
                  pickup={travel === "pickup"}
                  sharedPickupFee={totals.pickupFeeMinor != null && totals.pickupFeeMinor > 0}
                  busy={busy}
                  onAddMore={() => addToGroup(group.id, group.label, group.deadline)}
                  onChangeDate={() => changeGroupDate(group)}
                  dateError={attempted && group.deadline == null}
                  deliveryChoice={deliveryControl(group)}
                >
                  {settings?.bigOrders?.enabled === true ? <CartBigOrderNotice lines={group.lines} /> : null}
                  {group.lines.map(lineRow)}
                </ShopGroupSection>
              ))}
            </>
          ) : runs.map((run) => (
            <View key={run.supplierId} className="gap-3">
              {runs.length > 1 ? (
                <View className="flex-row flex-wrap items-center justify-between gap-2">
                  <Text className="text-body font-bold text-text-primary" accessibilityRole="header">
                    {`${run.runLabel.toUpperCase()} OF ${runs.length}`}
                  </Text>
                  <Text className="text-body text-text-secondary">
                    {run.clientSubtotalMinor == null ? "Not yet" : formatPhp(run.clientSubtotalMinor)}
                  </Text>
                </View>
              ) : null}
              {groups.length === 1 ? deliveryControl(groups[0]) : null}

              {run.lines.map(lineRow)}

              {!sampleBasket && runs.length > 1 ? (
                <SecondaryButton
                  label={`Add more to ${run.runLabel.toLowerCase()}`}
                  accessibilityLabel={`Add more to ${run.runLabel.toLowerCase()}`}
                  icon={<Plus size={16} color={colors.textPrimary} strokeWidth={2.5} />}
                  onPress={() => addToRun(run)}
                />
              ) : null}
            </View>
          ))}
          {sampleBasket ? (
            <Text className="text-caption text-text-secondary">{SAMPLE_BASKET_NOTE}</Text>
          ) : (
            <View className="flex-row flex-wrap gap-2">
              {!multi && runs.length === 1 ? (
                <SecondaryButton
                  className="min-w-[136px] flex-1"
                  label="Same shop"
                  accessibilityLabel={addMoreFromLabel(SINGLE_GROUP_LABEL)}
                  icon={<Plus size={16} color={colors.textPrimary} strokeWidth={2.5} />}
                  onPress={() => addToRun(runs[0])}
                />
              ) : null}
              <SecondaryButton
                className="min-w-[136px] flex-1"
                label={multi || runs.length !== 1 ? "Add products" : "All products"}
                accessibilityLabel={multi ? "Add products from any shop" : "Add something else to print"}
                icon={<Plus size={16} color={colors.textPrimary} strokeWidth={2.5} />}
                onPress={() => router.push("/request/category")}
              />
            </View>
          )}
        </View>

        {afterHours ? (
          <View className="mt-4">
            <ReviewScheduleCard
              view={afterHours}
              variant="checkout"
              hours={openingHoursLines(settings)}
              closures={afterHours.delayed ? upcomingClosures(settings?.operatingHours) : []}
            />
          </View>
        ) : null}

        <Section title={locked ? (travel === "pickup" ? "Pickup" : "Delivery") : "Delivery or pickup"} icon="pin">
          {travel === "pickup" && !hubPickupEnabled(settings) ? (
            <Text className="text-body text-error" accessibilityRole="alert">
              Hub pick-up is currently unavailable for new orders. {locked
                ? "Start a new print job and choose delivery. Your current basket is kept."
                : "Choose delivery below."}
            </Text>
          ) : null}
          {locked ? (
            <ChosenTravel
              choice={locked}
              hub={cart?.hubPickup ?? null}
              legZone={totals.legs[0] ? zoneLine(totals.legs[0].zone, totals.legs[0].distanceKm) : null}
            />
          ) : (
          <>
          <Segmented
            options={TRAVEL_CHOICES.filter((choice) => choice !== "pickup" || hubPickupEnabled(settings)).map((choice) => ({
              value: choice,
              label: travelLabel(choice),
              disabled: choice === "multi_drop",
            }))}
            value={travel}
            onChange={(next) => void setTravel(next as TravelChoice)}
            disabled={busy}
            accessibilityLabel="How your order gets to you"
          />
          <Text className="text-body text-text-secondary">{travelBlurb(travel)}</Text>
          {travel === "multi_drop" ? (
            <Text className="text-caption text-text-muted">
              Multi-drop is not offered on this order. Use Delivery for one address.
            </Text>
          ) : (
            <Text className="text-caption text-text-muted">
              Multi-drop is not offered yet.
            </Text>
          )}
          {travelCaveat(travel) && travel !== "multi_drop" ? (
            <Text className="text-caption text-text-muted">{travelCaveat(travel)}</Text>
          ) : null}

          {/*
            Collecting means one address, and it is GRIDGO's.

            This panel used to list every shop in the basket and tell the client
            to go round them. They do not: a GRIDGO rider brings each finished
            run to the office, and the client collects there. One pin, one
            label, however many presses ran the job.
          */}
          {travel === "pickup" ? (
            <CollectAtGridgo runCount={runs.length} />
          ) : (
            <>
              <Text className="text-caption text-text-muted">
                {multi
                  ? groupDeliveryNote(false)
                  : runs.length > 1
                    ? "Delivery is charged on each run, by the distance from where it is printed to your address."
                    : "Delivery is charged by the distance from where it is printed to your address."}
              </Text>
              <DeliveryZonesHelp settings={settings} />
              <View collapsable={false} ref={(node) => { fields.current.address = node; }}>
                <AddressBlock
                  cart={cart}
                  multiDrop={travel === "multi_drop"}
                  lines={lines}
                  error={
                    attempted && blockers.includes("address")
                      ? blockerLine("address")
                      : null
                  }
                  onChange={() =>
                    router.push({ pathname: "/request/where", params: { next: "checkout" } })
                  }
                />
              </View>
            </>
          )}
          </>
          )}
        </Section>

        {/* ---- Voucher ---------------------------------------------------- */}
        {/*
          Ahead of paying, because it changes what is paid: the QR amount
          below is already the total after the voucher.
        */}
        <CheckoutMemberPerk quote={cart?.clientQuote} busy={busy || placing} onChoose={choosePerk} />
        <View className="mt-3">
          <CheckoutVoucher
            key={cartId}
            cartId={cartId}
            fulfillmentMode={cart?.fulfillmentMode}
            quote={cart?.clientQuote}
            isOrganization={isOrganization}
            showServiceFee={serviceFeeVisibleToClient(settings)}
            busy={busy || placing}
            onApply={applyVoucher}
            onRemove={removeVoucher}
            onCode={applyCode}
          />
        </View>

        <Section title="Price breakdown" icon="receipt" sectionRef={(node) => { fields.current.priceBreakdown = node; }}>
          {loadError ? (
            <ErrorState label="Charges not loaded" body={loadError} onRetry={() => void load()} />
          ) : null}

          <View className="gg-card-flush px-4 py-1">
            <SpecRow
              label="Printing"
              value={
                totals.clientItemSubtotalMinor == null
                  ? "Not yet"
                  : formatPhp(totals.clientItemSubtotalMinor)
              }
            />

            {travel === "pickup" && totals.pickupFeeMinor != null ? (
              // Collected at the hub: its flat fee, "Free" at zero. Already
              // inside the total — GRIDGO counts it in the delivery slot. A
              // basket from several shops is still charged it once.
              <SpecRow
                label={multi ? "Pick-up · once per order" : "Pick-up"}
                value={hubFeeLabel(totals.pickupFeeMinor) ?? "Not yet"}
              />
            ) : multi && travel !== "pickup" ? (
              groups.map((group) => (
                <SpecRow
                  key={group.id}
                  label={deliveryFeeRowLabel(group, groups)}
                  value={group.deliveryFeeMinor == null ? "Set with your address" : formatPhp(group.deliveryFeeMinor)}
                />
              ))
            ) : travel === "pickup" ? (
              <SpecRow label="Delivery" value="None — you collect" />
            ) : totals.legs.length > 1 ? (
              totals.legs.map((leg) => (
                <SpecRow
                  key={leg.lineIds.join(",")}
                  label={`Delivery · ${leg.runLabel}`}
                  value={
                    leg.feeMinor == null
                      ? "Set with your address"
                      : withZone(formatPhp(leg.feeMinor), zoneLine(leg.zone, leg.distanceKm))
                  }
                />
              ))
            ) : (
              <SpecRow
                label="Delivery"
                value={
                  totals.deliveryFeeMinor == null
                    ? "Set with your address"
                    : withZone(
                        formatPhp(totals.deliveryFeeMinor),
                        totals.legs[0] ? zoneLine(totals.legs[0].zone, totals.legs[0].distanceKm) : null,
                      )
                }
              />
            )}

            {/* The fee is on the printing figure, so it is unknown while
                that is — never ₱0.00 for a basket with an unpriced line.
                Operations can hide the name of the fee without changing the
                pesos. No rate: gridgo-api prices a basket by a fee table it
                does not send clients (docs/SERVICE_FEE_API.md), and the live
                `serviceFeeRateBps` is a legacy flat rate that read "10%" on a
                45% charge. */}
            {serviceFeeVisibleToClient(settings) ? (
              <ServiceFeeRow
                explainOnly
                rateBps={null}
                pendingLabel={settings ? "Not yet" : "GRIDGO could not read its current charges"}
              />
            ) : null}

            {/* Already out of the total GRIDGO sends (#166): drawn, never subtracted. */}
            <OrganizationDiscountRow source={cart?.clientQuote} />
            {/* A member perk, the same way; it may sit beside a voucher (#475). */}
            <MemberPerkRow source={cart?.clientQuote} />
            {/* Already out of the total too (gridgo-api#204); the two never stack. */}
            <VoucherDiscountRow source={cart?.clientQuote} label={discountLineLabel(cart?.clientQuote?.voucher)} />


            <View className="flex-row flex-wrap items-baseline justify-between gap-3 py-3">
              <Text className="text-body-lg font-medium text-text-primary">Total</Text>
              <Text className="text-h3 text-text-primary">
                {totals.totalMinor == null ? "Not yet" : formatPhp(totals.totalMinor)}
              </Text>
            </View>
          </View>

          {totals.totalMinor == null && colourPriceCheck.length ? (
            <Text className="text-caption text-warning">
              Operations is checking the colour price with the shop. You can order once it’s confirmed.
            </Text>
          ) : totals.totalMinor == null && colourUnready.length ? (
            <Text className="text-caption text-text-muted">
              Pricing your pages. Open Artwork to check each page.
            </Text>
          ) : totals.totalMinor == null && unpriced.length ? (
            <Text className="text-caption text-text-muted">
              {unpriced.length === 1
                ? unpriced[0].listing?.pricingUnit === "per_page" && !unpriced[0].documentPages
                  ? "Upload the document before GRIDGO can calculate the total."
                  : `${lineName(unpriced[0])} has no price at its quantity, so the total lands once you change it.`
                : "Some items need attention before GRIDGO can calculate the total."}
            </Text>
          ) : totals.totalMinor == null && lines.some((line) => shopPaused(line.listing?.shopHours)) ? (
            // GRIDGO keeps the line's price but will not total or take it.
            <Text className="text-caption text-text-muted">
              One shop is closed. Remove its items to see your total and order now.
            </Text>
          ) : totals.totalMinor == null && totals.reasons.some((reason) => reason.code === "catalog_item_stale" || reason.code === "shop_unavailable") ? (
            <Text className="text-caption text-text-muted">
              Something in your order can no longer be printed as you picked it. Open it and pick
              again, or remove it.
            </Text>
          ) : totals.totalMinor == null ? (
            <Text className="text-caption text-text-muted">
              Add a map pin for each delivery so we can calculate the distance and total.
            </Text>
          ) : null}
          <Text className="text-caption text-text-secondary">
            {cashSelected ? "Your digital invoice is available after checkout." : invoiceNote(serviceFeeVisibleToClient(settings))}
          </Text>
          <MemberPerkNote source={cart?.clientQuote} />
          <OrganizationSavingsNote source={cart?.clientQuote} />
        </Section>

        {/* ---- Paying ----------------------------------------------------- */}
        {!noCash && (cashChoice.eligible || cashChoice.reason) ? (
          <Section title="Payment method" icon="wallet">
            {cashChoice.eligible ? (
              <CashCheckoutChoice selected={cashSelected} onChoose={(cash) => chooseMethod(cash ? "cash" : "qr_manual")} disabled={placing || busy} />
            ) : <Text className="text-body text-text-secondary">{cashChoice.reason}</Text>}
          </Section>
        ) : null}
        {cashSelected && totals.totalMinor != null ? (
          <Section title="Payment" icon="wallet"><CashCheckoutNote amountMinor={totals.totalMinor} multi={multi || runs.length > 1} /></Section>
        ) : noCash ? (
          <Section title="Payment" icon="wallet">
            <VoucherCoveredPayment
              voucherName={discountLineLabel(cart?.clientQuote?.voucher)}
              downpaymentPercent={totals.downpaymentPercent}
              balanceMinor={totals.balanceMinor}
            />
          </Section>
        ) : (
          <Section title="Payment" icon="wallet">
            <View collapsable={false} ref={(node) => { fields.current.proof = node; }} className="gap-3">
              <View className="gg-card-flush px-4 py-3">
                {totals.downpaymentMinor != null ? (
                  <>
                    <View className="flex-row flex-wrap items-baseline justify-between gap-2">
                      <Text className="text-body font-medium text-text-primary">
                        {totals.downpaymentPercent >= FULL_PAYMENT_PERCENT
                          ? "Pay in full now"
                          : `Send now (${totals.downpaymentPercent}%)`}
                      </Text>
                      <Text className="text-h3 font-bold text-text-primary">{formatPhp(totals.downpaymentMinor)}</Text>
                    </View>
                    {totals.downpaymentPercent < FULL_PAYMENT_PERCENT ? (
                      <SpecRow
                        label={`Before delivery (${FULL_PAYMENT_PERCENT - totals.downpaymentPercent}%)`}
                        value={totals.balanceMinor == null ? "—" : formatPhp(totals.balanceMinor)}
                        whole
                      />
                    ) : null}
                  </>
                ) : null}
                <Pressable
                  onPress={() => {
                    setPaymentGuide({ quote: quoteKey, step: "proof" });
                    setShowQr(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Show the GRIDGO QR to scan"
                  className="gg-touch mt-3 flex-row items-center gap-3 rounded-field bg-surface-variant px-3 py-3"
                  style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
                >
                  <QrCode size={22} color={colors.textPrimary} strokeWidth={2} aria-hidden />
                  <Text className="min-w-0 flex-1 text-button text-text-primary">Show payment QR</Text>
                  <Text className="text-caption text-text-secondary">{PAYMENT_CHOICE_LABEL}</Text>
                  <ChevronRight size={16} color={colors.textSecondary} aria-hidden />
                </Pressable>
                <Text className="mt-2 text-caption text-text-secondary">{CHECKOUT_PAY_INSTRUCTION}</Text>
              </View>
              {multi ? <MultiShopPaymentNote groups={groups} /> : null}

              <PaymentProofRow
                primaryUpload={readyToUpload}
                compact
                state={proof.state}
                reading={ocrReading}
                error={attempted && blockers.includes("proof") ? blockerLine("proof") : null}
                onPick={() => void proof.pick()}
                onReset={proof.reset}
                onRetry={() => void proof.retry()}
                disabled={placing}
              />
              <ReceiptAmountNote
                sentMinor={receiptMinor}
                dueMinor={totals.downpaymentMinor}
                reference={reference}
                disabled={placing}
                onPayNew={() => {
                  setPaymentGuide({ quote: quoteKey, step: "proof" });
                  setShowQr(true);
                }}
              />
            </View>

            <View collapsable={false} ref={(node) => { fields.current.reference = node; }}>
              <FormField
                label="Payment reference"
                error={
                  ocrReading
                    ? null
                    : (attempted || referenceTouched) && !referenceCheck.ok
                      ? proof.ocr.status === "unreadable" && !reference.trim()
                        ? OCR_UNREADABLE
                        : referenceCheck.reason
                      : null
                }
                helper={
                  ocrReading
                    ? OCR_READING
                    : proof.ocr.status === "unreadable"
                      ? OCR_UNREADABLE
                      : "Check this against your wallet receipt."
                }
              >
                <View className="relative">
                  <TextField
                    inputRef={referenceInput}
                    value={reference}
                    onChangeText={setReference}
                    onBlur={() => setReferenceTouched(true)}
                    placeholder="e.g. 1234567890123"
                    accessibilityLabel="Payment reference"
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={100}
                    editable={!ocrReading && !placing}
                  />
                  {ocrReading ? (
                    <View
                      pointerEvents="none"
                      className="absolute right-3 top-0 h-full justify-center"
                      accessibilityLabel="Reading the payment reference"
                    >
                      <ActivityIndicator size="small" color={colors.textMuted} />
                    </View>
                  ) : null}
                </View>
              </FormField>
            </View>

            <OrderDisclosure
              title={PAYMENT_DETAILS_TITLE}
              summary={settings?.cash?.enabled ? "GCash, Maya or a bank e-wallet." : PAYMENT_DETAILS_SUMMARY}
              icon="wallet"
              open={payDetailsOpen}
              onToggle={() => setPayDetailsOpen((open) => !open)}
            />
            {payDetailsOpen ? (
              <View className="gap-2 px-1">
                <Text className="text-caption text-text-muted">{settings?.cash?.enabled ? "Pay online by QR — GCash, Maya or a bank e-wallet." : DIGITAL_ONLY_NOTICE}</Text>
                {multi ? null : (
                  <Text className="text-caption text-text-muted">
                    {paymentPlanNote(totals.downpaymentPercent)}
                  </Text>
                )}
              </View>
            ) : null}
          </Section>
        )}


        {/*
          The same box the Artwork step drew, bound to this basket: ticked
          there, it is ticked here, and the client can still take it back
          before the order is placed. Last, so it is the thing read just above
          Place order.
        */}
        {rightsScope ? (
          <Section
            title="Print rights"
            icon="shield"
            sectionRef={(node) => { fields.current.rights = node; }}
            onLayout={({ nativeEvent }) => { reviewY.current.rights = nativeEvent.layout; }}
          >
            <View>
              <ArtworkRightsBox
                scope={rightsScope}
                onOpen={(href) => router.push(href)}
                disabled={placing}
              />
              {attempted && blockers.includes("rights") ? (
                <Text className="text-caption text-error" accessibilityRole="alert">
                  {blockerLine("rights")}
                </Text>
              ) : null}
            </View>
          </Section>
        ) : null}

        {/*
          The approval GRIDGO keeps with the order (gridgo-client#248): what is
          being approved, then the tap or the signature. Last, because it
          covers everything above it.
        */}
        {approvalMethod && approvalScope ? (
          <Section
            title="Final approval"
            icon="document"
            sectionRef={(node) => { fields.current.approval = node; }}
            onLayout={({ nativeEvent }) => { reviewY.current.approval = nativeEvent.layout; }}
          >
            <View>
              <CheckoutApproval
                method={approvalMethod}
                lines={lines}
                status={approvalState}
                signature={approvalDraft?.signature ?? null}
                onTap={(approved) => {
                  setApprovalError(null);
                  if (approved) useApproval.getState().approve(approvalScope, reviewedVersion);
                  else useApproval.getState().withdraw(approvalScope);
                }}
                onSign={() => {
                  setApprovalError(null);
                  router.push({ pathname: "/approval/sign", params: { scope: approvalScope, reviewed: reviewedVersion } });
                }}
                error={
                  approvalError ??
                  (attempted && (blockers.includes("approval") || blockers.includes("approval_signature"))
                    ? blockerLine(blockers.includes("approval") ? "approval" : "approval_signature")
                    : null)
                }
                disabled={placing}
              />
            </View>
          </Section>
        ) : null}
        {asksNewTotal ? (
          <View testID="new-total" collapsable={false} ref={(node) => { fields.current.newTotal = node; }}>
            <NewTotalCheck
              totalMinor={totals.totalMinor}
              disabled={placing}
              onAgree={() => { if (cartId) useNewTotals.getState().agree(cartId); setPlaceError(null); }}
            />
          </View>
        ) : null}

      </View>

    </FormScreen>
  );
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

/** "₱25.00 · Nearby" — the fee, then the zone it was priced in. */
function withZone(fee: string, zone: string | null): string {
  return zone ? `${fee} · ${zone}` : fee;
}

/**
 * Why a multi-shop order is paid in full, said where the client pays rather
 * than discovered on the QR. Info, not warning: nothing is wrong.
 */
function MultiShopPaymentNote({ groups }: { groups: ShopGroupView[] }) {
  const colors = useThemeColors();
  return (
    <View
      className="gg-panel flex-row gap-3"
      accessible
      accessibilityLabel={`${MULTI_SHOP_PAYMENT_TITLE}. ${multiShopPaymentNote(groups)}`}
    >
      <Info size={18} color={colors.info} strokeWidth={2} aria-hidden />
      <View className="min-w-0 flex-1 gap-1">
        <Text className="text-body font-medium text-text-primary">{MULTI_SHOP_PAYMENT_TITLE}</Text>
        <Text className="text-caption text-text-secondary">{multiShopPaymentNote(groups)}</Text>
      </View>
    </View>
  );
}

type CheckoutHeading = {
  title: string;
  icon: React.ComponentProps<typeof PrintSticker>["name"];
};

function SectionHeading({ title, icon }: CheckoutHeading) {
  return (
    <View className="flex-row items-center gap-2">
      <PrintSticker name={icon} size={28} />
      <Text accessibilityRole="header" className="min-w-0 flex-1 text-h3 font-bold text-text-primary">{title}</Text>
    </View>
  );
}

function Section({ children, sectionRef, onLayout, ...heading }: CheckoutHeading & {
  children: React.ReactNode;
  sectionRef?: React.Ref<View>;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  return (
    <View ref={sectionRef} onLayout={onLayout} collapsable={false} className="mt-6 gap-3">
      <SectionHeading {...heading} />
      {children}
    </View>
  );
}

/**
 * One thing in the basket: what it is, what it costs, and how to change it.
 *
 * The whole row opens the listing it came from. That is what a client reaches
 * for first — they tap the thing they want to change — and it was the one
 * gesture the row did not answer.
 *
 * Swiping and tapping Delete both ask for confirmation. The caller is
 * handed the line and puts a question in front of it.
 *
 * The action bar underneath carries what a tap on the row cannot say on its
 * own — the quantity, and a labelled way to each of the two screens. Its
 * labels wrap rather than truncate. "Add artw…" is not a control; it is a
 * control that has run out of room, and the fix is room rather than a shorter
 * word for artwork.
 */
function LineRow({
  grouped,
  late,
  dateInSchedule,
  line,
  artwork,
  serviceFeeRateBps,
  busy,
  onStalePhoto,
  onEdit,
  onArtwork,
  onQuantity,
  onRemove,
}: {
  grouped: boolean;
  late: boolean;
  dateInSchedule: boolean;
  line: CartLineRecord;
  /** Where this line's artwork stands with GRIDGO's check; null when it is fine. */
  artwork: LineArtworkStatus | null;
  /** GRIDGO's rate; null while the charges are unread, and then no figure. */
  serviceFeeRateBps: number | null;
  busy: boolean;
  /** Re-reads the basket when this line's sample link has expired. */
  onStalePhoto: () => Promise<void>;
  onEdit: () => void;
  onArtwork: () => void;
  onQuantity: (next: number) => void;
  onRemove: () => void;
}) {
  const colors = useThemeColors();
  const options = lineOptionLabels(line).join(" · ");
  const name = lineName(line);
  const readyBy = readyByDate(line.promiseBy);
  const clientAmount = clientLineAmountMinor(line, serviceFeeRateBps);
  // Closed for now: GRIDGO will not take this line, whatever it is priced at.
  const paused = shopPaused(line.listing?.shopHours);
  const layout = lineLayoutSummary(line);
  const coverSpine = coverSpineLineSummary(line);
  // Priced or checked by colour: the sheets, the pages' colour, the warning.
  const colour = line.colourPricing
    ? {
        sheets: sheetsLine(line.quantityMode, line.quantity, linePageCount(line), line.colourPricing.totalSheets ?? line.totalSheets),
        summary: linePricedByColour(line) ? colourSummary(line.colourPricing) : null,
        warning: oneColourWarning(line.colourPricing),
      }
    : null;
  const addProductsUnit = line.listing && isAddProductsListing(line.listing) ? line.listing : null;
  const unit = line.quantityMode
    ? quantityUnit(line.quantityMode, 1)
    : addProductsUnit
      ? unitDisplayNoun(
          addProductsUnit.unitName,
          addProductsUnit.pricingUnit === "per_package" ? addProductsUnit.packageQty : null,
        ).singular
      : null;
  const minQuantity = addProductsUnit?.minimumOrderQuantity ?? 1;
  // A sample is one piece, and a batch from one keeps its sample's specs (gridgo-api#222).
  const sampleCaption = sampleLineCaption(line);
  const cartUnitCaption =
    addProductsUnit && !sampleCaption && !colour && !line.documentPages
      ? `${quantityLine(addProductsUnit, line.quantity)} · ${unitLine(addProductsUnit)}`
      : null;
  const fixedQuantity = lineQuantityFixed(line);
  // GRIDGO refuses any change but quantity on a batch from a sample, so nothing offers one.
  const specsLocked = lineSpecsLocked(line);

  return (
    <SwipeToRemove label={name} onRemove={onRemove} disabled={busy}>
      <View className={grouped ? "border-t border-outline-subtle bg-surface" : "gg-card-flush bg-surface"}>
        <Pressable
          onPress={onEdit}
          disabled={specsLocked}
          accessibilityRole={specsLocked ? undefined : "button"}
          accessibilityLabel={`${name}.${specsLocked ? "" : " Change what you picked."}${readyBy ? ` Ready by ${readyBy}. ${READY_TIME_EXPLANATION}` : ""}${late ? " After your requested date." : ""}`}
          className="gg-touch"
          style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
        >
          <View className="flex-row gap-3 p-3">
            <View className="w-16">
              <SamplePhoto
                url={samplePhotoUri(line.listing?.photos?.[0], "thumb")}
                expiresAt={line.listing?.photos?.[0]?.downloadUrlExpiresAt}
                fileId={samplePhotoCacheKey(line.listing?.photos?.[0], "thumb")}
                viewerUrl={samplePhotoUri(line.listing?.photos?.[0])}
                viewerFileId={line.listing?.photos?.[0]?.fileId}
                onStale={onStalePhoto}
                altText={name}
                gutter="tight"
                frame="plain"
                emptyLabel="No sample"
              />
            </View>
            <View className="min-w-0 flex-1 gap-1">
              <Text className="text-body-lg font-bold text-text-primary">{name}</Text>
              {sampleCaption ? (
                <Text className="text-caption text-text-secondary">{sampleCaption}</Text>
              ) : null}
              {paused ? (
                <View className="gap-1">
                  <ShopHoursLine view={shopHoursView(line.listing?.shopHours)} />
                  <Text className="text-caption text-warning">{SHOP_PAUSED_LINE}</Text>
                </View>
              ) : null}
              {!grouped && !dateInSchedule ? <ReadyTime promiseBy={line.promiseBy} showExplanation={false} /> : null}
              {options ? (
                <Text className="text-caption text-text-secondary">
                  {options}
                </Text>
              ) : null}
              {colour ? (
                <>
                  {colour.sheets ? <Text className="text-caption text-text-secondary">{colour.sheets}</Text> : null}
                  {colour.summary ? <Text className="text-caption text-text-muted">{colour.summary}</Text> : null}
                  {colour.warning ? <Text className="text-caption text-warning">{colour.warning}</Text> : null}
                </>
              ) : line.documentPages ? (
                <Text className="text-caption text-text-secondary">{documentPagesSummary(line.documentPages)}</Text>
              ) : null}
              {/* The note as GRIDGO stored it, contacts already hidden. Edit reopens it. */}
              {line.specialInstructions?.trim() ? (
                <Text className="text-caption text-text-secondary" numberOfLines={3}>
                  Note: {line.specialInstructions.trim()}
                </Text>
              ) : null}
              {clientAmount == null ? (
                <Text className="text-caption text-warning">{unpricedLineReason(line)}</Text>
              ) : (
                <Text className="text-body font-bold text-text-primary">
                  {formatPhp(clientAmount)}
                </Text>
              )}
              {cartUnitCaption ? (
                <Text className="text-caption text-text-muted">{cartUnitCaption}</Text>
              ) : null}
              <Text
                className={
                  lineHasArtwork(line) ? "text-caption text-text-secondary" : "text-caption text-warning"
                }
              >
                {lineArtworkSummary(line)}
              </Text>
              {artwork ? (
                <Text
                  className={artwork.kind === "problem" ? "text-caption text-error" : "text-caption text-text-secondary"}
                  accessibilityLiveRegion="polite"
                >
                  {artwork.text}
                </Text>
              ) : null}
              {layout ? (
                <Text className={layout.tone === "warning" ? "text-caption text-warning" : "text-caption text-text-muted"}>
                  {layout.text}
                </Text>
              ) : null}
              {coverSpine ? (
                <Text
                  className={coverSpine.tone === "warning" ? "text-caption text-warning" : "text-caption text-text-muted"}
                  numberOfLines={3}
                >
                  {coverSpine.text}
                </Text>
              ) : null}
            </View>
          </View>
          {grouped && readyBy ? (
            <View className="gap-1 px-3 pb-3">
              <Text className="text-caption text-text-secondary">Ready by {readyBy}</Text>
              {late ? <Text className="text-caption font-medium text-warning">After your requested date. Check the date above.</Text> : null}
            </View>
          ) : null}
        </Pressable>

        <View className="flex-row flex-wrap items-stretch border-t border-outline-subtle">
          {fixedQuantity ? (
            <View className="justify-center px-4">
              <Text className="text-body font-medium text-text-primary">1 sample</Text>
            </View>
          ) : (
          <View className="flex-row items-center">
            <IconAction
              icon="minus"
              label={unit ? `One fewer ${unit} of ${name}` : `One fewer ${name}`}
              disabled={busy || line.quantity <= minQuantity}
              onPress={() => onQuantity(Math.max(minQuantity, line.quantity - 1))}
            />
            <Text className="min-w-8 text-center text-body font-medium text-text-primary">
              {line.quantity}
            </Text>
            <IconAction
              icon="plus"
              label={unit ? `One more ${unit} of ${name}` : `One more ${name}`}
              disabled={busy}
              onPress={() => onQuantity(line.quantity + 1)}
            />
          </View>
          )}

          {specsLocked ? null : (
            <>
              <View className="w-px self-stretch bg-outline-subtle" />
              <RowAction label="Edit" item={name} onPress={onEdit} />
              <View className="w-px self-stretch bg-outline-subtle" />
              <RowAction label="Artwork" item={name} onPress={onArtwork} />
            </>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete ${name}`}
            accessibilityHint="Asks before removing the item."
            disabled={busy}
            onPress={onRemove}
            className="w-11 min-h-11 items-center justify-center"
            style={({ pressed }) => ({ opacity: pressed || busy ? 0.55 : 1 })}
          >
            <Trash2 size={17} color={colors.textSecondary} aria-hidden />
          </Pressable>
        </View>
      </View>
    </SwipeToRemove>
  );
}

/**
 * A labelled way to one screen.
 *
 * Keep both actions legible at large text sizes by allowing them to wrap.
 */
function RowAction({ label, item, onPress }: { label: string; item: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label} for ${item}`}
      className="gg-touch min-w-[64px] flex-1 items-center justify-center px-1 py-3"
      style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
    >
      <Text className="text-center text-button text-text-primary">{label}</Text>
    </Pressable>
  );
}

/**
 * Where a collected order is collected from: GRIDGO's own counter.
 *
 * This panel used to name every shop in the basket and send the client round
 * them, which is the wrong product. GRIDGO is the counter — the rider brings
 * each finished run to the office and the client collects there — so however
 * many presses ran the job, there is exactly one pin here. Two office pins
 * would be the same mistake in a smaller size.
 *
 * The map link is the honest way to give a pin on a form: a static tile inside
 * a scrolling checkout sheet is a picture of a map, and what a person actually
 * wants at this point is directions in the app they already use.
 */
function CollectAtGridgo({ runCount }: { runCount: number }) {
  const colors = useThemeColors();

  return (
    <View className="gg-panel gap-3">
      <View className="flex-row items-start gap-2">
        <MapPin
          size={16}
          color={colors.textPrimary}
          strokeWidth={2}
          aria-hidden
        />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="text-body font-medium text-text-primary">
            {GRIDGO_OFFICE_LABEL}
          </Text>
          <Text className="text-caption text-text-muted">{GRIDGO_OFFICE.locality}</Text>
          <Text className="text-caption text-text-muted">{gridgoOfficeCoordLine()}</Text>
        </View>
      </View>

      <Text className="text-caption text-text-muted">
        {GRIDGO_OFFICE_BLURB}
        {runCount > 1
          ? " Every run comes here, so there is still only one place to go."
          : ""}
      </Text>

      <Pressable
        onPress={() => void Linking.openURL(gridgoOfficeMapUrl())}
        accessibilityRole="button"
        accessibilityLabel="Open GRIDGO Office in Maps"
        className="gg-touch flex-row items-center gap-1 self-start"
        style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
      >
        <Text className="text-button text-text-primary">Open in Maps</Text>
        <ChevronRight
          size={16}
          color={colors.textMuted}
          strokeWidth={2.5}
          aria-hidden
        />
      </Pressable>
    </View>
  );
}

/**
 * Delivery or pick-up as chosen before the match (#158), read back.
 *
 * Not a control: the printer was matched for this point, and GRIDGO refuses a
 * different one on this basket (`request_fulfillment_locked`). So it is stated,
 * with the one honest way to change it.
 */
function ChosenTravel({
  choice,
  hub,
  legZone,
}: {
  choice: api.RequestFulfilment;
  hub: api.HubPickup | null;
  legZone: string | null;
}) {
  const pickup = choice.fulfillmentMode === "pickup";
  return (
    <View className="gap-2">
      {pickup ? (
        <HubPickupPanel hub={hub} showFee={false} />
      ) : (
        <View className="gg-card gap-1" accessible>
          <Text className="text-body font-medium text-text-primary">
            {choice.dropoff?.label ?? fulfilmentSummary(choice)}
          </Text>
          {legZone ? <Text className="text-caption text-text-secondary">{legZone}</Text> : null}
        </View>
      )}
      <Text className="text-caption text-text-secondary">
        {pickup ? "To change pickup, start a new order." : "To change delivery, start a new order."}
      </Text>
    </View>
  );
}

function IconAction({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: "minus" | "plus";
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const Icon = icon === "minus" ? Minus : Plus;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      className={
        disabled
          ? "gg-touch gg-disabled items-center justify-center px-3 py-3"
          : "gg-touch items-center justify-center px-3 py-3"
      }
      style={({ pressed }) => (pressed && !disabled ? { opacity: 0.6 } : undefined)}
    >
      <Icon size={16} color={colors.textPrimary} strokeWidth={2.5} />
    </Pressable>
  );
}

/**
 * Where it goes.
 *
 * A missing pin is called out, because that — not the written address — is what
 * the delivery charge is measured from, and its absence is the reason the total
 * below says "Not yet".
 */
function AddressBlock({
  cart,
  multiDrop,
  lines,
  error,
  onChange,
}: {
  cart: api.Cart | null;
  multiDrop: boolean;
  lines: CartLineRecord[];
  error: string | null;
  onChange: () => void;
}) {
  const fallback = cart?.defaultDropoff ?? null;

  return (
    <View className="gap-3">
      <View className={error ? "gg-card-flush border border-error" : "gg-card-flush"}>
        <Pressable
          onPress={onChange}
          accessibilityRole="button"
          accessibilityLabel={fallback ? "Change the delivery address" : "Set the delivery address"}
          className="gg-touch flex-row items-center gap-3 p-4"
        >
          {({ pressed }) => (
            <>
              <View className="min-w-0 flex-1 gap-0.5">
                <Text className="text-body-lg font-medium text-text-primary">
                  {multiDrop ? "Default address" : "Delivery address"}
                </Text>
                <Text
                  className={error ? "text-caption text-error" : "text-caption text-text-muted"}
                  numberOfLines={2}
                >
                  {error ?? fallback?.label ?? "Not set yet"}
                </Text>
              </View>
              <Text className="text-button text-text-primary">{fallback ? "Change" : "Set"}</Text>
              {pressed ? (
                <View pointerEvents="none" className="gg-pressed absolute inset-0" />
              ) : null}
            </>
          )}
        </Pressable>
      </View>

      {multiDrop ? (
        <View className="gg-panel gap-3">
          <Text className="text-caption text-text-muted">
            Each item goes to its own address. Anything without one goes to the default above.
          </Text>
          {lines.map((line) => (
            <View key={line.id} className="gap-0.5">
              <Text className="text-body font-medium text-text-primary">{lineName(line)}</Text>
              <Text className="text-caption text-text-muted" numberOfLines={2}>
                {line.dropoff?.label ?? fallback?.label ?? "No address yet"}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * One row of mutually exclusive choices.
 *
 * Monochrome: the selected segment is the accent, never the action yellow. The
 * yellow on this screen belongs to Place order, and a sheet with four yellow
 * things on it has no primary action at all. An unavailable segment stays on
 * the row, dimmed and unpressable, so a client can see GRIDGO knows about it.
 */
function Segmented({
  options,
  value,
  onChange,
  disabled,
  accessibilityLabel,
}: {
  options: { value: string; label: string; disabled?: boolean }[];
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  accessibilityLabel: string;
}) {
  return (
    <View
      className="flex-row gap-2"
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
    >
      {options.map((option) => {
        const selected = option.value === value;
        const off = option.disabled || disabled;
        return (
          <Pressable
            key={option.value}
            onPress={() => !off && onChange(option.value)}
            disabled={off}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled: off }}
            accessibilityLabel={option.label}
            className={
              option.disabled
                ? "gg-chip gg-touch gg-disabled min-w-0 flex-1 justify-center bg-surface px-3"
                : selected
                  ? "gg-chip gg-touch min-w-0 flex-1 justify-center border-accent bg-accent px-3"
                  : "gg-chip gg-touch min-w-0 flex-1 justify-center bg-surface px-3"
            }
            style={({ pressed }) => (pressed && !off ? { opacity: 0.9 } : undefined)}
          >
            <Text
              className={
                selected && !option.disabled
                  ? "text-button text-accent-on"
                  : "text-button text-text-secondary"
              }
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
