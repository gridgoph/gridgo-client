import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { PrintSticker } from "@/components/PrintSticker";
import { GroupBigOrderNotice } from "@/components/BigOrderNotice";
import { ExpressRow } from "@/components/express/ExpressChrome";
import { GroupNotice } from "@/components/express/GroupNotice";
import { MemberRow } from "@/components/express/GroupCards";
import { ExpressBreakdown } from "@/components/express/ExpressBreakdown";
import { ExpressShopChoice, PayWithSheet } from "@/components/express/PaySheets";
import { CheckboxRow } from "@/components/form/CheckboxRow";
import { FormScreen } from "@/components/FormScreen";
import { ArtworkRightsBox } from "@/components/legal/ArtworkRightsBox";
import { QrPaySheet, paymentQrFromSettings } from "@/components/QrPaySheet";
import { SkeletonBlock } from "@/components/Skeleton";
import { useVouchers } from "@/store/vouchers";
import { usePaymentProof } from "@/hooks/usePaymentProof";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useServerNow } from "@/hooks/useVoucherClock";
import * as api from "@/lib/api";
import { cashErrorMessage, expressCashChoice } from "@/lib/cash";
import { distanceLabel, payableMinor } from "@/lib/express";
import { homeDistanceLine, isHomePrinter, printerName } from "@/lib/homePrinter";
import { isHost, pagesLine, timeLeft } from "@/lib/expressGroup";
import {
  expectedMemberPerk,
  MEMBER_PERK_CHANGED,
  memberPerkChangedMessage,
} from "@/lib/memberships";
import { checkPaymentReference } from "@/lib/payment";
import { afterSheetClose } from "@/lib/sheet";
import { useReceiptAmount } from "@/hooks/useReceiptAmount";
import { ReceiptAmountNote } from "@/components/ReceiptAmountNote";
import { approvedAmounts, CHECKOUT_TOTAL_CHANGED, RECEIPT_SHORT, receiptIsShort, placeErrorLine, type TotalMoved } from "@/lib/totalChanged";
import { VOUCHER_PRICE_UNAVAILABLE, voucherSettlesUpFront } from "@/lib/vouchers";
import { apiErrorCode } from "@/lib/whoPrints";
import { artworkRightsPayload, useArtworkRights } from "@/store/artworkRights";
import { CHANGED_WHILE_SENDING, samePayment, useExpressPayment } from "@/store/checkoutPayment";
import { groupError, useExpressGroup } from "@/store/expressGroup";
import {
  CHECKOUT_UNCONFIRMED,
  checkoutKey,
  isUncertainCheckout,
  reconcileGroupCheckout,
  settleCheckoutKey,
} from "@/lib/checkoutReconcile";
import { useGroupCheckout } from "@/store/groupCheckout";
import { usePlatformSettings } from "@/store/platformSettings";
import { useSession } from "@/store/session";

/** Keep the chosen shop in view. Every nearby option remains reachable. */
function ShopChoice({ group, locked, onChoose }: {
  group: api.ExpressGroup;
  locked: boolean;
  onChoose: (supplierId: string) => void;
}) {
  const shops = useGroupCheckout((state) => state.shops);
  const shopsError = useGroupCheckout((state) => state.shopsError);
  const supplierId = useGroupCheckout((state) => state.supplierId);
  const [showAll, setShowAll] = useState(false);
  const reload = async () => {
    if (!group.location) await useExpressGroup.getState().load(group.id);
    const latest = useExpressGroup.getState().byId[group.id];
    if (latest?.state === "checkout_open" && useGroupCheckout.getState().groupId === group.id) {
      await useGroupCheckout.getState().start(latest);
    }
  };
  if (shopsError || shops?.length === 0) {
    return (
      <View className="gap-2">
        <Text accessibilityRole="alert" className="text-body text-text-secondary">
          {shopsError ?? "No pickup shops are open nearby."}
        </Text>
        <SecondaryButton label="Refresh shops" onPress={() => void reload()} />
      </View>
    );
  }
  if (!shops) return <SkeletonBlock className="h-28" />;
  const selected = shops.find((shop) => shop.supplierId === supplierId);
  const visible = showAll ? shops : selected ? [selected] : shops.slice(0, 3);
  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap items-center justify-between gap-x-3">
        <Text className="text-body font-bold text-text-primary" accessibilityRole="header">
          {selected ? "Pickup shop" : "Choose a pickup shop"}
        </Text>
        {selected && shops.length > 1 ? (
          <Pressable className="gg-touch justify-center" accessibilityRole="button"
            accessibilityState={{ expanded: showAll, disabled: locked }}
            disabled={locked} onPress={() => setShowAll(!showAll)}>
            <Text className="text-button text-text-primary">{showAll ? "Show selected" : "Change shop"}</Text>
          </Pressable>
        ) : null}
      </View>
      <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel="Pickup shop">
        {visible.map((shop) => (
          <ExpressShopChoice
            key={shop.supplierId}
            shop={shop}
            selected={shop.supplierId === supplierId}
            disabled={locked}
            onPress={() => {
              setShowAll(false);
              if (shop.supplierId !== supplierId || !useGroupCheckout.getState().prepared) onChoose(shop.supplierId);
            }}
          />
        ))}
      </View>
      {!selected && shops.length > 3 ? (
        <SecondaryButton
          label={showAll ? "Show fewer" : `See all ${shops.length} shops`}
          disabled={locked}
          onPress={() => setShowAll(!showAll)}
        />
      ) : null}
    </View>
  );
}

/**
 * The host's one checkout for the whole group (gridgo-client#452): everyone's
 * prints by person, the delivery fee once, the total, and today's Express
 * payment. Members pay the host back outside the app.
 */
export default function GroupCheckoutScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === "string" ? params.id.trim() : "";
  const userId = useSession((state) => state.user?.id);
  const group = useExpressGroup((state) => state.byId[id]);
  const gone = useExpressGroup((state) => state.gone[id]);
  const error = useExpressGroup((state) => state.loadError[id]);
  const now = useServerNow(1000);
  useEffect(() => {
    if (id && userId && !group) void useExpressGroup.getState().load(id);
  }, [id, userId, group]);

  if (!id || (!group && gone)) {
    return (
      <GroupNotice title="Group unavailable" body={gone || "Open your group in Express to check out."}
        action="Go to Express" onPress={() => router.replace("/express")} />
    );
  }
  if (!group) {
    return error ? (
      <GroupNotice title="Group not loaded" body={error} action="Try again" onPress={() => void useExpressGroup.getState().load(id)} />
    ) : (
      <FormScreen>
        <View className="gg-page gap-4 pt-4" accessibilityRole="progressbar" accessibilityLabel="Loading the group">
          <SkeletonBlock className="h-24" />
          <SkeletonBlock className="h-40" />
        </View>
      </FormScreen>
    );
  }

  // A notification or a shared link can outlive checkout or open for a member.
  const host = isHost(group, userId) && group.me.userId === userId;
  const payLeft = timeLeft(group.payBy, now);
  if (!host || group.state !== "checkout_open" || !payLeft) {
    const open = group.state === "open";
    const expired = group.state === "checkout_open" && !payLeft;
    return (
      <GroupNotice
        icon={open || expired ? "clock" : "members"}
        title={!host ? "The host pays" : open ? "Still collecting files" : expired ? "Time to pay ran out" : "Checkout closed"}
        body={!host ? "Your share and updates are in the group." : open ? "Close the group to review everyone’s prints." : "Check your group for the latest status."}
        action="View group"
        onPress={() => router.replace({ pathname: "/express/group/[id]", params: { id } })}
      />
    );
  }

  return <GroupPayment key={id} group={group} payLeft={payLeft} />;
}

function GroupPayment({ group, payLeft }: { group: api.ExpressGroup; payLeft: string }) {
  const { id } = group;
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const scrollRef = useRef<{ scrollTo?: (opts: { y: number; animated?: boolean }) => void }>(null);
  const positions = useRef({ prints: 0, rights: 0 });
  const scrollTo = (key: keyof typeof positions.current) => {
    scrollRef.current?.scrollTo?.({ y: Math.max(0, positions.current[key] - 12), animated: !reducedMotion });
  };
  const prepared = useGroupCheckout((state) => state.groupId === id ? state.prepared : null);
  const preparing = useGroupCheckout((state) => state.preparing);
  const prepareError = useGroupCheckout((state) => state.error);
  const method = useExpressPayment((state) => state.method);
  const proofState = useExpressPayment((state) => state.proof);
  const reference = useExpressPayment((state) => state.reference);
  const owner = `express-group:${id}`;
  const rights = useArtworkRights((state) => state.agreed[owner] === true);
  const settings = usePlatformSettings((state) => state.settings);
  const user = useSession((state) => state.user);
  const proof = usePaymentProof(owner, useExpressPayment);
  const [sheet, setSheet] = useState<"pay" | "qr" | null>(null);
  // A close only clears its own sheet: Pay with's slide-out ends after the QR
  // has opened, and clearing whatever was open bounced the QR away (9BA29059).
  const closeSheet = (own: "pay" | "qr", next: "pay" | null = null) => () =>
    setSheet((current) => afterSheetClose(current, own, next));
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [reviewed, setReviewed] = useState<api.ExpressGroupPrepared | null>(null);
  const ticked = !!prepared && reviewed === prepared;
  const [placing, setPlacing] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [placeFailure, setPlaceError] = useState<string | TotalMoved | null>(null);
  const placeError = placeErrorLine(placeFailure, prepared?.quote);

  useEffect(() => {
    useExpressPayment.getState().bind(owner);
    void usePlatformSettings.getState().load().catch(() => undefined);
  }, [owner]);

  useEffect(() => {
    const current = useExpressGroup.getState().byId[id];
    if (current) void useGroupCheckout.getState().start(current);
    return () => {
      if (useGroupCheckout.getState().groupId === id) useGroupCheckout.getState().reset();
    };
  }, [id]);

  const quote = prepared?.quote ?? null;
  const pickup = group?.fulfillmentMode === "pickup";
  const noCash = voucherSettlesUpFront(quote);
  // Never ₱0.00 and never a QR before a shop has priced the order.
  const amountMinor = payableMinor({ downpaymentMinor: quote?.downpaymentMinor ?? quote?.totalMinor });
  const payShut = quote?.totalMinor == null || (!noCash && amountMinor == null);
  const cash = expressCashChoice(settings, user, group.fulfillmentMode, quote, prepared?.shop, true);
  const cashSelected = cash.eligible && method === "cash";
  const paid = noCash || cashSelected || (proofState.phase === "stored" && Boolean(proofState.fileId) && checkPaymentReference(reference).ok);
  const receiptMinor = useReceiptAmount(useExpressPayment, noCash || cashSelected ? null : proofState.fileId, amountMinor, sheet === "qr");
  const receiptShortLine = receiptIsShort(receiptMinor, amountMinor) ? RECEIPT_SHORT : null;
  const members = prepared?.group.members ?? group?.members ?? [];
  const printing = members.filter((member) => member.fileCount > 0);
  const pages = printing.reduce((sum, member) => sum + (member.pageCount ?? 0), 0);

  const blocker = !prepared || payShut
    ? "Waiting for the price."
    : !ticked
      ? "Check the list of prints."
      : !rights
        ? "Confirm your right to print these files."
        : !paid
          ? "Choose a payment method or add a receipt."
          : receiptShortLine;

  const changingVoucher = useVouchers((state) => state.changingCartId === prepared?.cartId);
  const sending = useRef(false);
  const place = async () => {
    const current = () => useGroupCheckout.getState().prepared === prepared && useExpressPayment.getState().cartId === owner;
    if (blocker || !prepared || !current() || sending.current || useVouchers.getState().changingCartId === prepared.cartId) return;
    sending.current = true;
    const tapped = useExpressPayment.getState();
    setPlacing(true);
    setPlaceError(null);
    const finish = (ordered: api.ExpressGroup) => {
      if (!current() || ordered.id !== id) return;
      settleCheckoutKey(`group:${id}`);
      useExpressGroup.getState().adopt(ordered);
      useExpressPayment.getState().reset();
      useArtworkRights.getState().setAgreed(owner, false);
      useGroupCheckout.getState().reset();
      router.replace({ pathname: "/express/group/[id]", params: { id } });
    };
    try {
      const artworkRights = await artworkRightsPayload();
      if (!current() || !useArtworkRights.getState().agreed[owner]) return;
      const checked = await useVouchers.getState().verifyExpressPrice(prepared.cartId, prepared.quote);
      if (!current() || !useArtworkRights.getState().agreed[owner]) return;
      if (checked !== "same") {
        if (checked !== "unavailable") void useGroupCheckout.getState().prepare();
        setPlaceError(
          checked === "unavailable"
            ? VOUCHER_PRICE_UNAVAILABLE
            : { from: prepared.quote, to: checked, paidByQr: !noCash && !cashSelected },
        );
        return;
      }
      if (!samePayment(useExpressPayment.getState(), tapped)) {
        setPlaceError(CHANGED_WHILE_SENDING);
        return;
      }
      const payment = noCash
        ? null
        : cashSelected
          ? ({ method: "cash" } as const)
          : { reference: reference.trim(), proofFileId: proofState.fileId as string };
      const result = await api.checkoutExpressGroup(group.id, {
        confirmation: prepared.confirmation,
        payment,
        artworkRights,
        expectedMemberPerkMinor: expectedMemberPerk(quote),
        idempotencyKey: checkoutKey(`group:${group.id}`),
        approved: approvedAmounts(prepared.quote, { cash: cashSelected }),
      });
      finish(result.group);
    } catch (failure) {
      if (!current()) return;
      if (isUncertainCheckout(failure)) {
        // The phone stopped waiting; the group may already be an order. Look first.
        setReconciling(true);
        const ordered = await reconcileGroupCheckout(group.id, {}, current);
        setReconciling(false);
        if (!current()) return;
        if (ordered) {
          finish(ordered);
          return;
        }
        setPlaceError(CHECKOUT_UNCONFIRMED);
        return;
      }
      settleCheckoutKey(`group:${group.id}`);
      const code = apiErrorCode(failure);
      if (code === "group_locked" || code === "group_host_required" || code === "group_membership_required") {
        await useExpressGroup.getState().load(id);
        setPlaceError("Check your group for the latest status.");
      } else if (code === "express_preview_required" || code === "group_preview_required" || code === "express_shop_unavailable") {
        void useGroupCheckout.getState().prepare();
        setPlaceError(code === "express_shop_unavailable" ? "That shop just closed. GRIDGO is finding the group another." : "Something changed. Check the new total, then pay.");
      } else if (code === MEMBER_PERK_CHANGED) {
        // Nothing was placed: preparing again reads GRIDGO's new total.
        await useGroupCheckout.getState().prepare();
        setPlaceError(
          memberPerkChangedMessage(useGroupCheckout.getState().prepared?.quote, !noCash && !cashSelected),
        );
      } else if (code === CHECKOUT_TOTAL_CHANGED) {
        // Preparing again reads the new total and asks the host to review it.
        await useGroupCheckout.getState().prepare();
        const next = useGroupCheckout.getState().prepared;
        setPlaceError(next && next !== prepared ? { from: prepared.quote, to: next.quote, paidByQr: !noCash && !cashSelected } : VOUCHER_PRICE_UNAVAILABLE);
      } else if (code && code.startsWith("cash_")) {
        useExpressPayment.getState().chooseMethod("qr_manual");
        setPlaceError(cashErrorMessage(code));
      } else if (code === "group_cash_limit_exceeded") {
        useExpressPayment.getState().chooseMethod("qr_manual");
        setPlaceError(groupError(failure, "Pay by QR instead."));
      } else {
        setPlaceError(groupError(failure, "The order was not placed. Try again."));
      }
    } finally {
      sending.current = false;
      setPlacing(false);
    }
  };

  const payValue = noCash
    ? (quote?.totalMinor ? "Voucher covers today’s payment" : "Covered by voucher")
    : cashSelected
      ? "Cash on delivery"
      : proofState.phase === "stored"
        ? "QR Ph · uploaded"
        : "QR Ph · add receipt";
  const working = placing || preparing || changingVoucher;
  const pending = Boolean(prepareError || payShut || !prepared);
  const reviewMismatch = !prepared || quote?.totalMinor == null ||
    prepared.group.totalMinor !== quote.totalMinor ||
    members.some((member) => member.amountOwedMinor == null) ||
    members.reduce((sum, member) => sum + (member.amountOwedMinor ?? 0), 0) !== quote.totalMinor;
  const rows = members.filter((member) => member.fileCount > 0 || (
    !reviewMismatch && member.userId === group.host.id && !!member.amountOwedMinor
  ));
  const amount = noCash || cashSelected ? quote?.totalMinor : amountMinor;
  const suffix = amount != null && amount > 0 ? ` · ${api.formatPhp(amount)}` : "";
  const next = !ticked ? "Review prints" : !rights ? "Review rights"
    : receiptShortLine ? "Review payment"
    : !paid ? (cash.eligible ? "Choose payment" : proofState.phase === "stored" ? "Check reference" : "Open QR payment")
      : "Place group order";
  const advance = () => {
    if (working || pending) return;
    if (!ticked) {
      setPeopleOpen(true);
      scrollTo("prints");
    } else if (!rights) {
      scrollTo("rights");
    } else if (!paid || receiptShortLine) {
      setSheet("pay");
    } else {
      void place();
    }
  };
  const footer = !prepared || pending ? null : (
    <View className="gap-2 border-t border-outline-subtle bg-surface px-4 py-2">
      {placeError ? <Text className="text-caption text-error" accessibilityRole="alert">{placeError}</Text> : null}
      <PrimaryButton
        label={reconciling ? "Checking your order…" : placing ? "Placing order…" : changingVoucher ? "Updating total…" : next + suffix}
        disabled={working}
        busy={working}
        accessibilityHint={blocker ?? undefined}
        onPress={advance}
      />
    </View>
  );

  return (
    <FormScreen scrollRef={scrollRef} footer={footer} contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 24 }}>
      <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <View className="max-w-full flex-row items-center gap-2">
          <PrintSticker name="clock" size={26} />
          <Text className="shrink text-body font-bold text-text-primary" accessibilityLabel={`${payLeft} left to pay`} style={{ fontVariant: ["tabular-nums"] }}>
            {payLeft} left
          </Text>
        </View>
        <Text className="text-caption text-text-secondary">{pickup ? "Pickup by you" : "One delivery"}</Text>
      </View>

      {settings?.bigOrders?.enabled === true ? <GroupBigOrderNotice pages={pages} /> : null}
      {pickup ? (
        <ShopChoice group={group} locked={working} onChoose={(supplierId) => {
          setPlaceError(null);
          void useGroupCheckout.getState().chooseShop(supplierId);
        }} />
      ) : prepared?.shop ? (
        <View className="flex-row items-center gap-3">
          <PrintSticker name="pin" size={30} />
          <View className="min-w-0 flex-1 gap-1">
            <Text className="text-body font-bold text-text-primary">{printerName(prepared.shop)}</Text>
            <Text className="text-caption text-text-secondary">
              {isHomePrinter(prepared.shop) ? homeDistanceLine(prepared.shop.distanceMeters) : distanceLabel(prepared.shop.distanceMeters)}
              {" · "}{group.dropoff?.label ?? "Delivery to you"}
            </Text>
          </View>
        </View>
      ) : null}

      <View className="gg-card-flush" onLayout={({ nativeEvent }) => { positions.current.prints = nativeEvent.layout.y; }}>
        <ExpressRow
          icon="members"
          title="Prints by person"
          value={`${printing.length} ${printing.length === 1 ? "person" : "people"} · ${pagesLine(pages)}`}
          open={peopleOpen}
          onToggle={() => setPeopleOpen((open) => !open)}
          divided={false}
        >
          <View className="-mx-4">
            {rows.map((member, index) => (
              <MemberRow
                key={member.userId}
                member={member}
                isHostRow={member.userId === group.host.id}
                divided={index > 0}
                onManage={null}
                showPaidBack={false}
                hideAmount={reviewMismatch}
              />
            ))}
          </View>
          {reviewMismatch ? (
            <Text className="text-caption text-text-secondary">Shares update when GRIDGO prices the group.</Text>
          ) : null}
        </ExpressRow>
        {!pending && prepared ? (
          <View className="border-t border-outline-subtle px-4 py-1">
            <CheckboxRow
              checked={ticked}
              onChange={(yes) => setReviewed(yes ? prepared : null)}
              disabled={working}
              label="The list looks right"
            />
          </View>
        ) : null}
      </View>

      {preparing ? (
        <View accessibilityRole="progressbar" accessibilityLabel="Updating group total" className="gap-2">
          <Text accessibilityLiveRegion="polite" className="text-body text-text-secondary">Pricing everyone’s files…</Text>
          <SkeletonBlock className="h-24" />
        </View>
      ) : prepareError || (prepared && payShut) ? (
        <View className="gap-2">
          <Text className="text-body text-error" accessibilityRole="alert">
            {prepareError ?? "The price isn’t ready yet."}
          </Text>
          <SecondaryButton label="Retry pricing" disabled={working} onPress={() => void useGroupCheckout.getState().prepare()} />
        </View>
      ) : null}

      {quote && prepared && !pending ? (
        <>
          <View className="gg-card-flush">
            <View className="px-4 py-3">
              <ExpressBreakdown
                key={prepared.cartId}
                quote={quote}
                cartId={prepared.cartId}
                group
                delivery={!pickup}
                disabled={placing}
                current={() => !sending.current && useGroupCheckout.getState().prepared === prepared}
                onChange={() => {
                  setPlaceError(null);
                  // The cart route only prices the host. Prepare the same
                  // basket to get everyone’s shares and a fresh confirmation.
                  void useGroupCheckout.getState().prepare();
                }}
              />
            </View>
            {noCash ? (
              <ExpressRow icon="wallet" title="Payment" value={payValue}
                trailing={<Text className="text-body text-success">{payValue}</Text>} />
            ) : (
              <ExpressRow icon="wallet" title="Pay with" value={payValue} disabled={working} onToggle={() => setSheet("pay")} />
            )}
          </View>
          <ReceiptAmountNote sentMinor={receiptMinor} dueMinor={amountMinor} reference={reference} disabled={working} onPayNew={() => setSheet("qr")} />
          <View className="gap-2" onLayout={({ nativeEvent }) => { positions.current.rights = nativeEvent.layout.y; }}>
            <Text className="text-caption text-text-secondary">You pay GRIDGO once. Collect each share outside the app.</Text>
            <ArtworkRightsBox scope={owner} disabled={working} onOpen={(href: Href) => router.push(href)} />
          </View>
        </>
      ) : null}

      <PayWithSheet
        open={sheet === "pay" && !noCash && !pending}
        onClose={closeSheet("pay")}
        onShowQr={() => setSheet("qr")}
        proof={proof}
        cash={cash}
        amountMinor={amountMinor}
      />
      <QrPaySheet
        open={sheet === "qr" && !noCash && !pending}
        onClose={closeSheet("qr", "pay")}
        downpaymentMinor={amountMinor}
        downpaymentPercent={amountMinor === quote?.totalMinor ? 100 : quote?.downpaymentPercent}
        paymentKind={amountMinor === quote?.totalMinor ? "checkout" : "initial"}
        imageUrl={paymentQrFromSettings(settings)?.imageUrl}
      />
    </FormScreen>
  );
}
