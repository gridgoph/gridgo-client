import { useRouter, type Href } from "expo-router";
import { Bike, ChevronDown, RotateCw, Store } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { ExpressBigOrderNotice } from "@/components/BigOrderNotice";
import { Pressable } from "@/components/Pressable";

import { PrimaryButton } from "@/components/PrimaryButton";
import { PrintSticker } from "@/components/PrintSticker";
import { ChoiceChips, ExpressRow } from "@/components/express/ExpressChrome";
import { MemberPerkNote } from "@/components/MemberParts";
import { PayWithSheet, PlaceSheet, ShopSheet, ShopTags, shopFacts } from "@/components/express/PaySheets";
import { ExpressBreakdown, MoneyLine } from "@/components/express/ExpressBreakdown";
import { CheckboxRow } from "@/components/form/CheckboxRow";
import { GuideTarget } from "@/components/GuideTarget";
import { ArtworkRightsBox } from "@/components/legal/ArtworkRightsBox";
import { QrPaySheet, paymentQrFromSettings } from "@/components/QrPaySheet";
import { VoucherNotice } from "@/components/VoucherCodeField";
import { useVouchers } from "@/store/vouchers";
import { usePaymentProof } from "@/hooks/usePaymentProof";
import { useServerDeadlineNow } from "@/hooks/useServerDeadlineNow";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { cashErrorMessage, expressCashChoice } from "@/lib/cash";
import {
  CHECKOUT_PLACED_LATE,
  CHECKOUT_UNCONFIRMED,
  checkoutKey,
  checkoutStartedAt,
  PLACED_NOTE_MS,
  isUncertainCheckout,
  reconcileCheckout,
  settleCheckoutKey,
} from "@/lib/checkoutReconcile";
import { userFacingError } from "@/lib/copy";
import { choicesKey, filePageCount, paperLabel, planLabel, selectedPages, expressPayBlocker, looksRightHolds, noExpressShopLine, payableMinor } from "@/lib/express";
import { reviewInk } from "@/lib/expressPreview";
import { HOME_PICKUP_BEFORE_PAYMENT, isHomePrinter, printerName, printerPhrase } from "@/lib/homePrinter";
import {
  expectedMemberPerk,
  MEMBER_PERK_CHANGED,
  memberPerkChangedMessage,
  memberPerkLabel,
  memberPerkOf,
} from "@/lib/memberships";
import { checkPaymentReference } from "@/lib/payment";
import { expressPaymentLine } from "@/lib/printerMap";
import { serverNow } from "@/lib/serverClock";
import { afterSheetClose } from "@/lib/sheet";
import { isSameScanCopyOrder, placeScanCopyOrder, unheardScanCopyOrder } from "@/lib/scanCopyAttempt";
import { liveGeneration } from "@/lib/live";
import { useNewTotals } from "@/store/newTotals";
import { useReceiptAmount } from "@/hooks/useReceiptAmount";
import { NewTotalCheck } from "@/components/NewTotalCheck";
import { UnheardScanOrder } from "@/components/express/UnheardScanOrder";
import { ReceiptAmountNote } from "@/components/ReceiptAmountNote";
import { approvedAmounts, CHECKOUT_TOTAL_CHANGED, RECEIPT_SHORT, receiptIsShort, placeErrorLine, type TotalMoved } from "@/lib/totalChanged";
import { VOUCHER_PRICE_UNAVAILABLE, voucherSettlesUpFront } from "@/lib/vouchers";
import { apiErrorCode } from "@/lib/whoPrints";
import { artworkRightsPayload, useArtworkRights } from "@/store/artworkRights";
import { CHANGED_WHILE_SENDING, samePayment, useExpressPayment } from "@/store/checkoutPayment";
import { expressChoices, expressFlow, useExpress } from "@/store/express";
import { originalSizeLabel, scanCopyRequestBody } from "@/lib/scanCopy";
import { requestContext, useExpressRequest } from "@/store/expressRequest";
import { usePlatformSettings } from "@/store/platformSettings";
import { useSession } from "@/store/session";

/** One rights tick covers whatever this Express order becomes. */
export const EXPRESS_RIGHTS_SCOPE = "express";
/** The payment draft's owner: bound once, so recreating the draft keeps the receipt. */
export const EXPRESS_PAYMENT_OWNER = "express";

function useExpressPay() {
  const prints = useExpress((state) => state.prints);
  const paperOriginal = useExpress((state) => state.paperOriginal);
  const supplierId = useExpress((state) => state.supplierId);
  const chosenShop = useExpress((state) => state.chosenShop);
  const fareLimit = useExpress((state) => state.fareLimit);
  const fulfilment = useExpress((state) => state.fulfilment);
  const place = useExpress((state) => state.place);
  const draftState = useExpress((state) => state.draft);
  const tickedKey = useExpress((state) => state.tickedKey);
  const shopsOnly = useExpress((state) => state.shopsOnly);
  const verifiedOnly = useExpress((state) => state.verifiedOnly);
  const links = useExpress((state) => state.links);
  const choices = expressChoices({ prints, supplierId, fulfilment, place, fareLimit, shopsOnly, verifiedOnly, links });
  const key = choicesKey(choices);
  const draft = paperOriginal ? null : (draftState.status === "ready" && draftState.key === key ? draftState.draft : null);
  const settings = usePlatformSettings((state) => state.settings);
  const user = useSession((state) => state.user);
  const quote = paperOriginal ? (chosenShop?.quote ?? null) : (draft?.quote ?? null);
  const cash = expressCashChoice(settings, user, fulfilment, quote, draft?.shop ?? chosenShop);
  const method = useExpressPayment((state) => state.method);
  // A3: checkout takes no payment; the client pays once the shop accepts. Paper originals always pay upfront.
  const payLater = !paperOriginal && draft?.paymentTiming === "after_acceptance" && !voucherSettlesUpFront(quote);
  const noCash = !paperOriginal && voucherSettlesUpFront(quote);
  const shops = useExpress((state) => state.shops);
  const whoPrints = useExpress((state) => state.whoPrints);
  const amountMinor = paperOriginal ? (quote?.totalMinor ?? null) : payableMinor(quote);
  // No shop, no quote, no amount: nothing on this step may ask for money (9BA29059).
  const payBlocker = paperOriginal
    ? (!place || (fulfilment === "delivery" && !place.addressId)
        ? { kind: "stop" as const, line: fulfilment === "delivery" ? "Choose a saved place to deliver to." : "Choose where you are first." }
        : !chosenShop || amountMinor == null
          ? { kind: "no_shop" as const, line: "Choose a Scan and copy shop first." }
          : null)
    : expressPayBlocker({
        place: place != null,
        fulfilment,
        withPrinter: whoPrints === "on",
        shopCount: shops ? shops.length : null,
        shopChosen: supplierId != null || (whoPrints === "on" && fareLimit != null),
        draft: draftState.status === "idle" || draftState.key !== key ? "idle" : draftState.status,
        draftMessage: draftState.status === "error" ? draftState.message : null,
        amountMinor,
        asksPayment: !noCash && !payLater,
      });
  return {
    paperOriginal,
    chosenShop,
    draft,
    draftState,
    quote,
    cash: payLater || paperOriginal ? { ...cash, eligible: false } : cash,
    cashSelected: !payLater && !paperOriginal && cash.eligible && method === "cash",
    noCash,
    payLater,
    amountMinor,
    payBlocker,
    ticked: looksRightHolds(tickedKey, choices),
    settings,
  };
}

function ShopRow({ onPress }: { onPress: () => void }) {
  const colors = useThemeColors();
  const shops = useExpress((state) => state.shops);
  const supplierId = useExpress((state) => state.supplierId);
  const place = useExpress((state) => state.place);
  const fulfilment = useExpress((state) => state.fulfilment);
  const shopsError = useExpress((state) => state.shopsError);
  const shop = shops?.find((row) => row.supplierId === supplierId) ?? null;
  const unread = !shops && Boolean(shopsError);
  if (place && ((shops && !shops.length) || unread)) {
    // Nobody to choose, or the list did not load: say why and what next, and let the row read again.
    const title = unread ? "Shops did not load" : "No open Express shop nearby";
    const line = shopsError ?? noExpressShopLine(fulfilment);
    return (
      <Pressable
        onPress={() => void useExpress.getState().loadShops()}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${line} Try again`}
        className="min-h-14 flex-row items-center gap-3 px-4 py-2.5"
        style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
      >
        <Store size={18} color={colors.textSecondary} strokeWidth={2} aria-hidden />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="text-body font-bold text-text-primary">{title}</Text>
          <Text className="text-caption text-text-secondary">{line}</Text>
        </View>
        <View className="flex-row items-center gap-1">
          <RotateCw size={16} color={colors.textPrimary} strokeWidth={2} aria-hidden />
          <Text className="text-body font-medium text-text-primary underline">Try again</Text>
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      disabled={!place}
      accessibilityRole="button"
      accessibilityLabel={shop ? `Shop: ${printerName(shop)}. ${shopFacts(shop)}. Change shop` : "Choose a shop"}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2.5"
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      <Store size={18} color={colors.textSecondary} strokeWidth={2} aria-hidden />
      <View className="min-w-0 flex-1 gap-0.5">
        {shop ? (
          <>
            <View className="flex-row items-center gap-2">
              <Text className="min-w-0 shrink text-body font-bold text-text-primary" numberOfLines={1}>
                {printerName(shop)}
              </Text>
              <ShopTags shop={shop} />
            </View>
            <Text className="text-caption text-text-secondary" numberOfLines={1}>
              {shopFacts(shop)}
            </Text>
          </>
        ) : (
          <Text className="text-body text-text-secondary">
            {!place ? "Set where you are first" : "Finding shops…"}
          </Text>
        )}
      </View>
      <View style={{ transform: [{ rotate: "-90deg" }] }}>
        <ChevronDown size={18} color={colors.textMuted} strokeWidth={2} aria-hidden />
      </View>
    </Pressable>
  );
}

/**
 * Who prints it, picked on the step before: one row that leads back there.
 * "Just print it" names the printer GRIDGO picked once the draft has one.
 */
function PrinterRow() {
  const fareLimit = useExpress((state) => state.fareLimit);
  const fulfilment = useExpress((state) => state.fulfilment);
  const place = useExpress((state) => state.place);
  const chosenShop = useExpress((state) => state.chosenShop);
  const { draft } = useExpressPay();
  const printer = fareLimit ? (draft?.shop ?? null) : (chosenShop ?? draft?.shop ?? null);
  const name = printerName(printer);
  const home = isHomePrinter(printer);
  const title = fareLimit ? "Just print it" : (name ?? "Choose a printer");
  const how = fulfilment === "delivery" ? `Deliver to ${place?.label ?? "…"}` : "You pick it up";
  const picked = fareLimit && name ? `GRIDGO picked ${printerPhrase(printer, "a")}` : null;
  // Before paying for a pickup at someone's home: the street comes after payment.
  const homePickup = home && fulfilment === "pickup" ? HOME_PICKUP_BEFORE_PAYMENT : null;
  const line = [picked, how, homePickup].filter(Boolean).join(". ");
  return (
    <Pressable
      onPress={() => useExpress.getState().goTo("printer")}
      accessibilityRole="button"
      accessibilityLabel={`Printer: ${title}. ${line}. Change`}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2.5"
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      <PrintSticker name={home ? "pin" : "building"} size={28} />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-body font-bold text-text-primary">
          {title}
        </Text>
        {picked ? (
          <Text className="text-caption text-text-secondary" numberOfLines={1}>
            {picked}
          </Text>
        ) : null}
        <Text className="text-caption text-text-secondary">
          {how}
        </Text>
        {homePickup ? <Text className="text-caption text-text-secondary">{homePickup}</Text> : null}
      </View>
      <Text className="text-body font-medium text-text-primary underline">Change</Text>
    </Pressable>
  );
}

/** The same files and print choices the customer confirmed in Preview. */
function PrintRecap() {
  const perPage = useExpress((state) => state.printVersion === 2);
  const files = useExpress((state) => state.files);
  const prints = useExpress((state) => state.prints);
  if (!files.length) return null;
  return (
    <View className="gg-card gap-3">
      {files.map((file) => {
        const print = prints.find((row) => row.fileId === file.fileId);
        const pages = filePageCount(file);
        const count = print && pages ? selectedPages(pages, print.pageRange) : pages;
        const facts = [
          print?.pageRange
            ? `${count === 1 ? "Page" : "Pages"} ${print.pageRange.replace(/,\s*/g, ", ")}`
            : count ? `${count} ${count === 1 ? "page" : "pages"}` : null,
          print && (print.product === "plans" ? planLabel(print.planSize) : paperLabel(print.paper)),
          print && `${print.copies} ${print.copies === 1 ? "copy" : "copies"}`,
        ];
        return (
          <View key={file.fileId} className="flex-row items-center gap-3">
            <PrintSticker name="document" size={34} />
            <View className="min-w-0 flex-1 gap-0.5">
              <Text className="text-body font-bold text-text-primary">{file.originalFilename}</Text>
              <Text className="text-body text-text-secondary">{facts.filter(Boolean).join(" · ")}</Text>
              {print ? (
                <Text className="text-body text-text-secondary">
                  {[reviewInk(print, perPage), print.sides === "two" ? "Two-sided" : null].filter(Boolean).join(" · ")}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function PayStep() {
  const router = useRouter();
  const fulfilment = useExpress((state) => state.fulfilment);
  const place = useExpress((state) => state.place);
  const method = useExpressPayment((state) => state.method);
  const proofState = useExpressPayment((state) => state.proof);
  const { paperOriginal, chosenShop, draft, draftState, quote, cash, noCash, payLater, amountMinor, payBlocker } = useExpressPay();
  const withPrinter = useExpress((state) => state.whoPrints === "on");
  const paying = useExpress((state) => state.leaving || Boolean(draft && state.checkouts[draft.cartId]));
  const [sheet, setSheet] = useState<"shop" | "place" | "pay" | "qr" | null>(null);
  // A sheet reports its close once its slide-out ends. By then "Show the QR to
  // scan" may already have opened the next sheet, so a close only clears its
  // own sheet: clearing whatever was open sent the QR straight back to Pay
  // with, before its plate could load (9BA29059).
  const closeSheet = (own: NonNullable<typeof sheet>, next: typeof sheet = null) => () =>
    setSheet((current) => afterSheetClose(current, own, next));
  const [totalOpen, setTotalOpen] = useState(false);
  const proof = usePaymentProof(EXPRESS_PAYMENT_OWNER, useExpressPayment);
  useEffect(() => {
    useExpressPayment.getState().bind(EXPRESS_PAYMENT_OWNER);
  }, []);
  const settings = usePlatformSettings((state) => state.settings);
  const reference = useExpressPayment((state) => state.reference);
  const receiptMinor = useReceiptAmount(
    useExpressPayment,
    noCash || payLater || (method === "cash" && cash.eligible) ? null : proofState.fileId,
    amountMinor,
    sheet === "qr",
  );

  const payValue = noCash
    ? "Voucher covers it"
    : payLater
      ? "After the shop accepts"
    : method === "cash" && cash.eligible
      ? "Cash on delivery"
      : proofState.phase === "stored"
        ? "QR Ph · receipt added"
        : "QR Ph · add receipt";
  // The payment row opens only once there is a shop, a quote and an amount.
  const payShut = Boolean(payBlocker) && !payLater;
  const totalValue = quote?.totalMinor != null
    ? api.formatPhp(quote.totalMinor)
    : draftState.status === "error" || payBlocker?.kind === "no_shop" || payBlocker?.kind === "stop"
      ? "Not priced"
      : "…";

  return (
    <View className="gap-3">
      {settings?.bigOrders?.enabled === true ? <ExpressBigOrderNotice /> : null}
      {paperOriginal ? null : <PrintRecap />}
      {withPrinter ? null : (
        <ChoiceChips
          label="Pick up or deliver"
          options={[
            { value: "pickup", label: "Pick up" },
            { value: "delivery", label: "Deliver" },
          ]}
          value={fulfilment}
          onChange={(next) => useExpress.getState().setFulfilment(next)}
        />
      )}
      <View className="gg-card-flush">
        {withPrinter ? (
          <PrinterRow />
        ) : (
          <>
            <GuideTarget step="express.shop">
              <ShopRow onPress={() => setSheet("shop")} />
            </GuideTarget>
            <ExpressRow
              icon={fulfilment === "delivery" ? Bike : "pin"}
              title={fulfilment === "delivery" ? "Deliver to" : "Near"}
              value={place ? (fulfilment === "delivery" && !place.addressId ? "Choose a saved place" : place.label) : "Choose"}
              onToggle={() => setSheet("place")}
            />
          </>
        )}
        {payLater ? (
          <ExpressRow
            icon="wallet"
            title="Pay"
            value={payValue}
            trailing={<Text className="text-body text-text-secondary">After the shop accepts</Text>}
          />
        ) : payShut ? (
          <ExpressRow
            icon="wallet"
            title="Pay with"
            value="Not yet"
            trailing={<Text className="text-body text-text-muted">Not yet</Text>}
          />
        ) : (
          <ExpressRow icon="wallet" title="Pay with" value={payValue} onToggle={() => setSheet("pay")} />
        )}
        <ExpressRow
          icon="receipt"
          title="Total"
          value={totalValue}
          open={totalOpen}
          onToggle={() => setTotalOpen((open) => !open)}
        >
          {paperOriginal && quote ? (
            <View className="gap-1">
              <MoneyLine
                label={`Scan & printing (${paperOriginal.sheets} ${originalSizeLabel(paperOriginal.size)} ${paperOriginal.sheets === 1 ? "sheet" : "sheets"}${chosenShop?.scanCopy ? ` · ${chosenShop.scanCopy.totalPrints} ${chosenShop.scanCopy.totalPrints === 1 ? "print" : "prints"}` : ""})`}
                value={quote.clientItemSubtotalMinor != null ? api.formatPhp(quote.clientItemSubtotalMinor) : "—"}
              />
              {fulfilment === "delivery" ? (
                <MoneyLine label="Delivery" value={quote.deliveryFeeMinor != null ? api.formatPhp(quote.deliveryFeeMinor) : "—"} />
              ) : null}
              <View className="my-1 h-px bg-outline-subtle" />
              <MoneyLine label="Total" value={quote.totalMinor != null ? api.formatPhp(quote.totalMinor) : "—"} strong />
            </View>
          ) : draft && quote ? (
            <ExpressBreakdown
              key={draft.cartId}
              quote={quote}
              cartId={draft.cartId}
              delivery={fulfilment === "delivery"}
              payLater={payLater}
              disabled={paying}
              current={() => {
                const state = useExpress.getState();
                return !state.leaving && !state.checkouts[draft.cartId] && state.draft.status === "ready" && state.draft.draft === draft;
              }}
              onSending={(voucherId) => useExpress.getState().noteVoucherSent(draft.cartId, voucherId)}
              onChange={(next, voucherId) => {
                useExpress.getState().adoptQuote(draft.cartId, next);
                useExpress.getState().chooseVoucher(voucherId);
              }}
            />
          ) : (
            <Text className="text-caption text-text-muted">
              {draftState.status === "error"
                ? draftState.message
                : payBlocker?.kind === "no_shop" || payBlocker?.kind === "stop"
                  ? payBlocker.line
                  : "Pricing…"}
            </Text>
          )}
        </ExpressRow>
        {/* The client's voucher did not come along to this price: said here, open or not. */}
        {draft && draftState.status === "ready" && draftState.voucherNote ? (
          <View className="px-4 pb-4">
            <VoucherNotice ok={false} text={draftState.voucherNote.text} />
            {draftState.voucherNote.retry ? (
              <Pressable
                onPress={() => void useExpress.getState().retryVoucher()}
                disabled={paying}
                accessibilityRole="button"
                accessibilityLabel="Try the voucher again"
                accessibilityState={{ disabled: paying }}
                className="gg-touch justify-center self-start"
              >
                <Text className="text-button text-text-primary underline">Try again</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {/* A member sees their perk before they pay, without opening the total. */}
        {quote && !totalOpen && memberPerkOf(quote) > 0 ? (
          <View className="gap-1 px-4 pb-4" testID="express-perk">
            <MoneyLine label={memberPerkLabel(quote)} value={`−${api.formatPhp(memberPerkOf(quote))}`} off />
            <MemberPerkNote source={quote} />
          </View>
        ) : null}
      </View>
      {draftState.status === "error" && !totalOpen ? (
        <Text className="text-caption text-error" accessibilityRole="alert">
          {draftState.message}
        </Text>
      ) : null}
      {payShut ? null : (
        <ReceiptAmountNote sentMinor={receiptMinor} dueMinor={amountMinor} reference={reference} disabled={paying} onPayNew={() => setSheet("qr")} />
      )}
      <ArtworkRightsBox scope={EXPRESS_RIGHTS_SCOPE} onOpen={(href: Href) => router.push(href)} />

      <ShopSheet open={sheet === "shop"} onClose={closeSheet("shop")} />
      <PlaceSheet open={sheet === "place"} onClose={closeSheet("place")} />
      <PayWithSheet
        open={sheet === "pay" && !payShut}
        onClose={closeSheet("pay")}
        onShowQr={() => setSheet("qr")}
        proof={proof}
        cash={cash}
        amountMinor={amountMinor}
      />
      <QrPaySheet
        open={sheet === "qr" && !payShut && amountMinor != null}
        onClose={closeSheet("qr", "pay")}
        downpaymentMinor={amountMinor}
        downpaymentPercent={100}
        imageUrl={paymentQrFromSettings(settings)?.imageUrl}
      />
    </View>
  );
}

/** What still stops Place order, in the order the client meets it on screen. */
function blockerLine(input: {
  draft: boolean;
  ticked: boolean;
  delivery: boolean;
  addressOk: boolean;
  paid: boolean;
  rights: boolean;
}): string | null {
  if (input.delivery && !input.addressOk) return "Choose a saved place to deliver to.";
  if (!input.draft) return "Waiting for the price.";
  if (!input.ticked) return "Tick Looks right.";
  if (!input.paid) return "Add your payment receipt and reference.";
  if (!input.rights) return "Confirm your print rights above.";
  return null;
}

type PaymentRefusal = { quote: api.ExpressQuote | null; qrOpensAt: string | null };

function useCheckoutError(error: string | PaymentRefusal | TotalMoved | null, quote: api.ExpressQuote | null) {
  const now = useServerDeadlineNow(error && typeof error !== "string" && "qrOpensAt" in error ? error.qrOpensAt : null);
  if (!error || typeof error === "string") return error;
  if ("from" in error) return placeErrorLine(error, quote);
  if (error.quote !== quote) return null;
  const line = error.qrOpensAt
    ? expressPaymentLine(error.qrOpensAt, now)
    : "This order can't be paid at this hour. Try again in the morning.";
  return line ? `${line} Your files are saved.` : null;
}

export function PayFooter() {
  const router = useRouter();
  const { paperOriginal, chosenShop, draft, quote, cashSelected, noCash, payLater, ticked, amountMinor, payBlocker } = useExpressPay();
  const fulfilment = useExpress((state) => state.fulfilment);
  const place = useExpress((state) => state.place);
  const prints = useExpress((state) => state.prints);
  const proof = useExpressPayment((state) => state.proof);
  const reference = useExpressPayment((state) => state.reference);
  const rights = useArtworkRights((state) => state.agreed[EXPRESS_RIGHTS_SCOPE] === true);
  const changingVoucher = useVouchers((state) => state.changingCartId === draft?.cartId);
  const [busy, setBusy] = useState(false);
  const placing = useRef(false);
  const [checkoutError, setError] = useState<string | PaymentRefusal | TotalMoved | null>(null);
  const error = useCheckoutError(checkoutError, quote);
  const [reconciling, setReconciling] = useState(false);
  const [placedNote, setPlacedNote] = useState<string | null>(null);
  // Set once GRIDGO has the order: the screen is on its way out.
  const leaving = useExpress((state) => state.leaving);
  const placed = useRef(false);
  /** An earlier Scan and copy order with no answer: it is settled before Place order comes back. */
  const [scanUnheard, setScanUnheard] = useState(unheardScanCopyOrder);
  const printerSort = useExpress((state) => state.printerSort);
  const asksNewTotal = useNewTotals((state) => Boolean(draft && state.asked[draft.cartId]));

  // The tick and the receipt belong to the order just sent. They are cleared
  // once this screen has gone, never while it is still drawn: cleared first,
  // the footer read the empty box as a blocker and flashed "Tick that you may
  // print these files" over an order that had gone through (gridgo-client#479).
  useEffect(
    () => () => {
      if (!placed.current) return;
      useExpressPayment.getState().reset();
      useArtworkRights.getState().setAgreed(EXPRESS_RIGHTS_SCOPE, false);
    },
    [],
  );

  const paid = noCash || payLater || cashSelected || (proof.phase === "stored" && Boolean(proof.fileId) && checkPaymentReference(reference).ok);
  // Recorded by the step above (`useReceiptAmount`), which owns the QR.
  const receiptMinor = useExpressPayment((state) =>
    noCash || payLater || cashSelected || !proof.fileId ? null : (state.receiptAmounts[proof.fileId] ?? null),
  );
  const receiptShortLine = receiptIsShort(receiptMinor, amountMinor) ? RECEIPT_SHORT : null;
  const blocker = payBlocker?.line ?? blockerLine({
    draft: paperOriginal ? Boolean(chosenShop && quote?.totalMinor != null) : Boolean(draft),
    ticked,
    delivery: fulfilment === "delivery",
    addressOk: Boolean(place?.addressId),
    paid,
    rights,
  }) ?? receiptShortLine ?? (asksNewTotal ? "Agree to the new total first." : null);

  const waitingScan = paperOriginal && scanUnheard?.owner === liveGeneration() ? scanUnheard : null;
  const scanPrint = prints[0];
  /** The Scan and copy order on screen, once nothing stops it. */
  const scanBody: api.CreateScanCopyOrderBody | null =
    paperOriginal && !blocker && chosenShop && place && scanPrint && quote?.totalMinor
      ? {
          ...scanCopyRequestBody({ paperOriginal, print: scanPrint, fulfilment, place, sort: printerSort }),
          supplierId: chosenShop.supplierId,
          expectedTotalMinor: quote.totalMinor,
          ...(scanPrint.note.trim() ? { note: scanPrint.note.trim() } : {}),
          payment: { method: "qr_manual", reference: reference.trim(), proofFileId: proof.fileId as string },
        }
      : null;
  const openScanOrder = (orderId: string) => {
    placed.current = true;
    useExpress.getState().leave();
    requestAnimationFrame(() => router.replace({ pathname: "/order/[id]", params: { id: orderId } }));
  };
  const scanRefused = (failure: unknown) => {
    const code = apiErrorCode(failure);
    if (code === "scan_copy_shop_unavailable" || code === "scan_copy_price_changed") {
      void useExpress.getState().loadPrinters();
      setError(
        code === "scan_copy_price_changed"
          ? "The shop's price updated. Review the refreshed price and try again."
          : "That shop is no longer available for this size. Choose another shop.",
      );
      useExpress.getState().goTo("printer");
    } else {
      setError(userFacingError(failure, "Your order was not placed. Try again."));
    }
  };

  const placeOrder = async () => {
    const tapped = useExpressPayment.getState();
    const tickedKey = useExpress.getState().tickedKey;
    // The receipt, the rights and the preview tick, still as they were at the tap.
    const unchanged = () =>
      samePayment(useExpressPayment.getState(), tapped)
      && useArtworkRights.getState().agreed[EXPRESS_RIGHTS_SCOPE] === true
      && useExpress.getState().tickedKey === tickedKey;
    // How to order's sample is never placed.
    if (useExpress.getState().sample || placing.current || placed.current || leaving || placedNote) return;
    if (paperOriginal) {
      if (busy || !scanBody || unheardScanCopyOrder()) return;
      placing.current = true;
      setBusy(true);
      setError(null);
      setPlacedNote(null);
      const flow = expressFlow();
      const owner = liveGeneration();
      const current = () => expressFlow() === flow && liveGeneration() === owner;
      const print = scanPrint;
      try {
        const artworkRights = await artworkRightsPayload();
        const now = useExpress.getState();
        if (!current() || now.leaving) return;
        if (!unchanged() || now.chosenShop !== chosenShop || now.place !== place || now.fulfilment !== fulfilment || now.prints[0] !== print || now.paperOriginal !== paperOriginal) {
          setError(CHANGED_WHILE_SENDING);
          return;
        }
        const orderId = await placeScanCopyOrder({ ...scanBody, artworkRights });
        if (current()) openScanOrder(orderId);
      } catch (failure) {
        if (!current()) return;
        const waiting = unheardScanCopyOrder();
        setScanUnheard(waiting);
        if (!waiting) scanRefused(failure);
      } finally {
        placing.current = false;
        setBusy(false);
      }
      return;
    }
    if (blocker || !draft || busy || useVouchers.getState().changingCartId === draft.cartId) return;
    const activeDraft = useExpress.getState().draft;
    if (activeDraft.status !== "ready" || activeDraft.draft !== draft) return;
    placing.current = true;
    setBusy(true);
    setError(null);
    setPlacedNote(null);
    const cartId = draft.cartId;
    const startedAt = checkoutStartedAt();
    // Claimed at the tap, before anything is awaited, so "Order the regular way"
    // closes from this instant. Until the checkout goes out, nothing has left
    // the phone and `letGo` returns the cart to what it was.
    const flow = expressFlow();
    const current = () => expressFlow() === flow;
    const owner = liveGeneration();
    const sameAccount = () => liveGeneration() === owner;
    const earlier = useExpress.getState().checkouts[cartId];
    useExpress.getState().beginExpressCheckout(cartId, startedAt);
    let sent = false;
    const sentProof = noCash || payLater || cashSelected ? null : proof.fileId;
    const letGo = () => useExpress.getState().settleExpressCheckout(cartId, earlier ? "unknown" : "settled");
    // The order screen, once GRIDGO has the order however the phone heard of it.
    const openOrder = (orderId: string) => {
      // The client has left this Express attempt: the order is in Orders, the screen stays where they are.
      if (!current()) return;
      placed.current = true;
      if (draft.acceptFirst) {
        // The waiting screens draw the map and say "Next nearest" from what the client chose from.
        useExpressRequest.getState().remember(orderId, requestContext(useExpress.getState()));
      }
      // Lift the back guard first; the replace runs once that render landed.
      useExpress.getState().leave();
      requestAnimationFrame(() => router.replace({ pathname: "/express/order/[id]", params: { id: orderId } }));
    };
    try {
      const artworkRights = await artworkRightsPayload();
      const wallet = useVouchers.getState();
      if (current() && !useExpress.getState().leaving && draft.quote) {
        const checked = await wallet.verifyExpressPrice(cartId, draft.quote);
        if (!current() || useExpress.getState().leaving) {
          letGo();
          return;
        }
        if (checked !== "same") {
          letGo();
          if (checked !== "unavailable") {
            useExpress.getState().adoptQuote(cartId, checked);
            useNewTotals.getState().ask(cartId);
          }
          setError(checked === "unavailable"
            ? VOUCHER_PRICE_UNAVAILABLE
            : { from: draft.quote, to: checked, paidByQr: !noCash && !payLater && !cashSelected });
          return;
        }
      }
      const payment = noCash || payLater
        ? null
        : cashSelected
          ? ({ method: "cash" } as const)
          : { reference: reference.trim(), proofFileId: proof.fileId as string };
      // Left behind by the client leaving this Express attempt: never sent.
      const live = useExpress.getState();
      if (!current() || live.leaving || live.draft.status !== "ready" || live.draft.draft !== draft) {
        letGo();
        return;
      }
      if (!unchanged()) {
        letGo();
        setError(CHANGED_WHILE_SENDING);
        return;
      }
      sent = true;
      const { order } = await api.checkoutExpress(cartId, {
        confirmation: draft.confirmation,
        payment,
        artworkRights,
        expectedMemberPerkMinor: expectedMemberPerk(quote),
        idempotencyKey: checkoutKey(cartId),
        approved: approvedAmounts(draft.quote, { cash: cashSelected, later: payLater }),
      });
      settleCheckoutKey(cartId);
      useExpress.getState().settleExpressCheckout(cartId, "placed");
      openOrder(order.id);
    } catch (failure) {
      if (isUncertainCheckout(failure)) {
        // The phone stopped waiting; GRIDGO may still have placed it. Never say "not placed" before looking.
        setReconciling(true);
        const outcome = await reconcileCheckout(cartId, { proofFileId: sentProof }, {}, sameAccount);
        setReconciling(false);
        if (!sameAccount()) return;
        if (outcome.placed) {
          settleCheckoutKey(cartId);
          useExpress.getState().settleExpressCheckout(cartId, "placed");
          setPlacedNote(CHECKOUT_PLACED_LATE);
          setTimeout(() => { if (sameAccount()) openOrder(outcome.orderId); }, PLACED_NOTE_MS);
          return;
        }
        // Still unknown: kept, so the switch waits until Pay hears this cart's own answer.
        if (sent) useExpress.getState().settleExpressCheckout(cartId, "unknown");
        else letGo();
        setError(CHECKOUT_UNCONFIRMED);
        return;
      }
      settleCheckoutKey(cartId);
      // Refused for sure, or never sent: nothing was placed from this cart. Any other cart keeps its own state.
      if (sent) useExpress.getState().settleExpressCheckout(cartId, "settled");
      else letGo();
      const code = apiErrorCode(failure);
      if (code === "express_preview_required") {
        useExpress.getState().setTicked(false);
        void useExpress.getState().refreshDraft();
        setError("Something changed. Check the preview and tick Looks right again.");
      } else if (code === MEMBER_PERK_CHANGED) {
        // Nothing was placed: the same cart, priced again by GRIDGO.
        const fresh = (await api.getCart(cartId, { fresh: true }).catch(() => null))?.clientQuote ?? null;
        if (fresh) {
          useExpress.getState().adoptQuote(cartId, fresh);
          useNewTotals.getState().ask(cartId);
        }
        setError(memberPerkChangedMessage(fresh, !noCash && !payLater && !cashSelected));
      } else if (code === CHECKOUT_TOTAL_CHANGED) {
        const fresh = (await api.getCart(cartId, { fresh: true }).catch(() => null))?.clientQuote ?? null;
        if (!current()) return;
        useNewTotals.getState().ask(cartId);
        if (fresh) useExpress.getState().adoptQuote(cartId, fresh);
        setError(fresh ? { from: draft.quote, to: fresh, paidByQr: !noCash && !payLater && !cashSelected } : VOUCHER_PRICE_UNAVAILABLE);
      } else if (code === "express_shop_unavailable") {
        const state = useExpress.getState();
        if (state.whoPrints === "on") {
          void state.loadPrinters();
          setError("That printer just closed. Choose another printer.");
          state.goTo("printer");
        } else {
          void state.loadShops();
          setError("That shop just closed. Choose another shop.");
        }
      } else if (code === "express_payment_unavailable") {
        const body = failure instanceof api.ApiError ? failure.body : null;
        const opens = body && typeof body === "object" && "qrOpensAt" in body ? body.qrOpensAt : null;
        setError({ quote, qrOpensAt: typeof opens === "string" && Date.parse(opens) > serverNow().getTime() ? opens : null });
      } else if (code && code.startsWith("cash_")) {
        useExpressPayment.getState().chooseMethod("qr_manual");
        setError(cashErrorMessage(code));
      } else {
        setError(userFacingError(failure, "Your order was not placed. Try again."));
      }
    } finally {
      placing.current = false;
      setBusy(false);
    }
  };

  const amount = quote?.totalMinor != null ? ` · ${api.formatPhp(quote.totalMinor)}` : "";
  const disabled = busy || changingVoucher || leaving || Boolean(blocker || placedNote);
  const guidance = payBlocker?.kind === "no_shop" ? "Place order opens once a shop can take it." : blocker;
  const label = placedNote || leaving
    ? "Opening your order…"
    : reconciling
      ? "Checking your order…"
      : busy
        ? draft?.acceptFirst ? "Sending…" : "Placing order…"
        : draft?.acceptFirst ? `Send order${amount}` : `Place order${amount}`;
  return (
    <View className="gap-2 border-t border-outline-subtle bg-surface px-4 pb-2 pt-2">
      {!ticked ? (
        <CheckboxRow
          checked={false}
          onChange={(next) => useExpress.getState().setTicked(next)}
          label="Looks right"
          hint="Your files print as set on Preview"
        />
      ) : null}
      {asksNewTotal ? (
        <NewTotalCheck
          totalMinor={quote?.totalMinor ?? null}
          disabled={busy}
          onAgree={() => { if (draft) useNewTotals.getState().agree(draft.cartId); setError(null); }}
        />
      ) : null}
      {waitingScan && !leaving ? (
        <UnheardScanOrder
          attempt={waitingScan}
          unchanged={scanBody != null && isSameScanCopyOrder(waitingScan, scanBody)}
          onPlaced={openScanOrder}
          onUnheard={() => setScanUnheard(unheardScanCopyOrder())}
          onSettled={(failure) => {
            setScanUnheard(null);
            if (failure) scanRefused(failure);
            // Discarded: the new order is looked over again before it can be placed.
            else useExpress.getState().setTicked(false);
          }}
        />
      ) : null}
      {leaving || waitingScan ? null : placedNote ? (
        <Text className="text-caption text-success" accessibilityRole="alert">
          {placedNote}
        </Text>
      ) : reconciling ? (
        <Text className="text-caption text-text-secondary" accessibilityLiveRegion="polite">
          GRIDGO is taking longer than usual. Checking whether your order went through…
        </Text>
      ) : error ? (
        <Text className="text-caption text-error" accessibilityRole="alert">{error}</Text>
      ) : !busy && guidance && payBlocker?.kind !== "error" ? (
        <Text className="text-caption text-text-secondary" accessibilityLiveRegion="polite">{guidance}</Text>
      ) : !busy && payLater ? (
        <Text className="text-caption text-text-secondary">
          {draft?.acceptFirst
            ? "Pay after the shop accepts your order."
            : "Pay within 5 minutes of the shop accepting."}
        </Text>
      ) : null}
      <PrimaryButton
        label={label}
        disabled={disabled || waitingScan != null}
        busy={busy}
        accessibilityHint={busy || leaving || placedNote ? undefined : guidance ?? undefined}
        onPress={() => void placeOrder()}
      />
    </View>
  );
}
