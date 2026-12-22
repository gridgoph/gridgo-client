import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { Check, House, Receipt, Store, Users, Wallet, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { GroupBigOrderNotice } from "@/components/BigOrderNotice";
import { ExpressRow } from "@/components/express/ExpressChrome";
import { GroupNotice } from "@/components/express/GroupNotice";
import { MemberRow } from "@/components/express/GroupCards";
import { MemberPerkNote } from "@/components/MemberParts";
import { PayWithSheet, shopFacts } from "@/components/express/PaySheets";
import { CheckboxRow } from "@/components/form/CheckboxRow";
import { FormScreen } from "@/components/FormScreen";
import { ArtworkRightsBox } from "@/components/legal/ArtworkRightsBox";
import { QrPaySheet, paymentQrFromSettings } from "@/components/QrPaySheet";
import { SkeletonBlock } from "@/components/Skeleton";
import { VoucherCodeField } from "@/components/VoucherCodeField";
import { usePaymentProof } from "@/hooks/usePaymentProof";
import { useThemeColors } from "@/hooks/useTheme";
import { useServerNow } from "@/hooks/useVoucherClock";
import * as api from "@/lib/api";
import { cashCheckoutChoice, cashErrorMessage } from "@/lib/cash";
import { distanceLabel, payableMinor } from "@/lib/express";
import { homeDistanceLine, isHomePrinter, printerName } from "@/lib/homePrinter";
import { firstName, isHost, pagesLine, timeLeft } from "@/lib/expressGroup";
import {
  expectedMemberPerk,
  MEMBER_PERK_CHANGED,
  memberPerkChangedMessage,
  memberPerkLabel,
  memberPerkOf,
} from "@/lib/memberships";
import { checkPaymentReference } from "@/lib/payment";
import { afterSheetClose } from "@/lib/sheet";
import { voucherDisplayName, voucherSettlesUpFront } from "@/lib/vouchers";
import { apiErrorCode } from "@/lib/whoPrints";
import { artworkRightsPayload, useArtworkRights } from "@/store/artworkRights";
import { useExpressPayment } from "@/store/checkoutPayment";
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

function MoneyLine({
  label,
  value,
  strong = false,
  off = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
  /** Something GRIDGO took off the total. */
  off?: boolean;
}) {
  const ink = off ? "text-success" : "text-text-primary";
  return (
    <View className="flex-row items-center justify-between gap-3 py-0.5">
      <Text className={strong ? "min-w-0 shrink text-body font-bold text-text-primary" : "min-w-0 shrink text-body text-text-secondary"}>
        {label}
      </Text>
      <Text className={strong ? "text-body font-bold text-text-primary" : `text-body ${ink}`}>{value}</Text>
    </View>
  );
}

/** Pickup: the host picks the shop everyone's prints wait at. */
function ShopChoice() {
  const colors = useThemeColors();
  const shops = useGroupCheckout((state) => state.shops);
  const shopsError = useGroupCheckout((state) => state.shopsError);
  const supplierId = useGroupCheckout((state) => state.supplierId);
  const preparing = useGroupCheckout((state) => state.preparing);
  if (shopsError) return <Text className="text-caption text-error">{shopsError}</Text>;
  if (!shops) return <SkeletonBlock className="h-28" />;
  if (!shops.length) return <Text className="text-body text-text-secondary">No Express shop is open near you right now.</Text>;
  return (
    <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel="Pick up from">
      {shops.slice(0, 6).map((shop) => {
        const chosen = shop.supplierId === supplierId;
        return (
          <Pressable
            key={shop.supplierId}
            onPress={() => void useGroupCheckout.getState().chooseShop(shop.supplierId)}
            disabled={preparing}
            accessibilityRole="radio"
            accessibilityState={{ selected: chosen, disabled: preparing }}
            className={chosen ? "min-h-14 flex-row items-center gap-3 rounded-card border-2 border-accent bg-surface px-3 py-2" : "min-h-14 flex-row items-center gap-3 rounded-card border border-outline bg-surface px-3 py-2"}
          >
            {isHomePrinter(shop) ? (
              <House size={20} color={colors.textSecondary} strokeWidth={2} aria-hidden />
            ) : (
              <Store size={20} color={colors.textSecondary} strokeWidth={2} aria-hidden />
            )}
            <View className="min-w-0 flex-1">
              <Text className="text-body font-bold text-text-primary" numberOfLines={1}>
                {printerName(shop)}
              </Text>
              <Text className="text-caption text-text-secondary" numberOfLines={1}>
                {shopFacts(shop)}
              </Text>
            </View>
            {chosen ? <Check size={18} color={colors.textPrimary} strokeWidth={2.5} aria-hidden /> : null}
          </Pressable>
        );
      })}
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
  const colors = useThemeColors();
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
  const [ticked, setTicked] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);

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
  const payShut = !noCash && amountMinor == null;
  const cash = cashCheckoutChoice(
    settings,
    user,
    quote ? ({ fulfillmentMode: group?.fulfillmentMode, clientQuote: quote } as unknown as api.Cart) : null,
  );
  const cashSelected = cash.eligible && method === "cash";
  const paid = noCash || cashSelected || (proofState.phase === "stored" && Boolean(proofState.fileId) && checkPaymentReference(reference).ok);
  const members = prepared?.group.members ?? group?.members ?? [];
  const printing = members.filter((member) => member.fileCount > 0);
  const pages = printing.reduce((sum, member) => sum + (member.pageCount ?? 0), 0);

  const blocker = !prepared
    ? pickup && !preparing ? "Choose a pickup shop." : "Waiting for the price."
    : !ticked
      ? "Check the list of prints."
      : !paid
        ? "Add your payment receipt and reference."
        : !rights
          ? "Confirm your right to print these files."
          : null;

  const applyCode = async (code: string) => {
    if (!prepared) return false;
    try {
      const { voucher } = await api.addVoucherCode(code);
      const result = await api.applyCartVoucher(prepared.cartId, { voucherId: voucher.id });
      if (result.cart.clientQuote) useGroupCheckout.getState().adoptQuote(result.cart.clientQuote);
      return true;
    } catch {
      return false;
    }
  };

  const removeVoucher = async () => {
    if (!prepared) return;
    try {
      const result = await api.removeCartVoucher(prepared.cartId);
      if (result.cart.clientQuote) useGroupCheckout.getState().adoptQuote(result.cart.clientQuote);
    } catch {
      // The quote keeps the voucher; paying still works.
    }
  };

  const sending = useRef(false);
  const place = async () => {
    setAttempted(true);
    const current = () => useGroupCheckout.getState().prepared === prepared && useExpressPayment.getState().cartId === owner;
    if (blocker || !prepared || !current() || sending.current) return;
    sending.current = true;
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
      });
      finish(result.group);
    } catch (failure) {
      if (!current()) return;
      if (isUncertainCheckout(failure)) {
        // The phone stopped waiting; the group may already be an order. Look first.
        setReconciling(true);
        const ordered = await reconcileGroupCheckout(group.id);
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
    ? "Voucher covers it"
    : cashSelected
      ? "Cash on delivery"
      : proofState.phase === "stored"
        ? "QR Ph · receipt added"
        : "QR Ph · add receipt";
  const voucherOff = quote?.voucherDiscountMinor ?? 0;
  const message = placeError ?? prepareError ?? (attempted ? blocker : null);

  const footer = (
    <View className="gap-2 border-t border-outline-subtle bg-surface px-4 pb-2 pt-2">
      <CheckboxRow checked={ticked} onChange={setTicked} label="The list looks right" hint="Each person set their own pages and copies" />
      {message ? (
        <Text className="text-caption text-error" accessibilityRole="alert">
          {message}
        </Text>
      ) : null}
      <Pressable
        onPress={() => void place()}
        // Stays pressable while something is missing, so a press says what.
        disabled={placing}
        accessibilityRole="button"
        accessibilityHint={blocker ?? undefined}
        className={placing || blocker ? "gg-btn-primary gg-disabled" : "gg-btn-primary"}
      >
        <Text className="text-button text-action-yellow-on">
          {reconciling ? "Checking your order…" : placing ? "Placing order…" : `Pay for the group${quote?.totalMinor != null ? ` · ${api.formatPhp(quote.totalMinor)}` : ""}`}
        </Text>
      </Pressable>
    </View>
  );

  return (
    <FormScreen footer={footer} contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 24 }}>
      <View className="flex-row items-center justify-between gap-3">
        <Text className="min-w-0 flex-1 text-body text-text-secondary">You pay GRIDGO once for everyone.</Text>
        {payLeft ? (
          <Text className="text-body font-bold text-text-primary" accessibilityLabel={`${payLeft} left to pay`} style={{ fontVariant: ["tabular-nums"] }}>
            {payLeft} left
          </Text>
        ) : null}
      </View>

      {settings?.bigOrders?.enabled === true ? <GroupBigOrderNotice pages={pages} /> : null}
      {pickup ? (
        <View className="gap-2">
          <Text className="text-body font-bold text-text-primary">Pick up from</Text>
          <ShopChoice />
        </View>
      ) : prepared?.shop ? (
        <View className="flex-row items-center gap-3 rounded-card border border-outline bg-surface px-4 py-3">
          {isHomePrinter(prepared.shop) ? (
            <House size={18} color={colors.textSecondary} strokeWidth={2} aria-hidden />
          ) : (
            <Store size={18} color={colors.textSecondary} strokeWidth={2} aria-hidden />
          )}
          <View className="min-w-0 flex-1">
            <Text className="text-body font-bold text-text-primary" numberOfLines={1}>
              {printerName(prepared.shop)}
            </Text>
            <Text className="text-caption text-text-secondary" numberOfLines={1}>
              {isHomePrinter(prepared.shop) ? "Nearest open printer" : "Nearest open shop"} · {isHomePrinter(prepared.shop) ? homeDistanceLine(prepared.shop.distanceMeters) : distanceLabel(prepared.shop.distanceMeters)} · delivers to {group?.dropoff?.label ?? "you"}
            </Text>
          </View>
        </View>
      ) : null}

      <View className="gg-card-flush">
        <ExpressRow
          icon={Users}
          title="Prints by person"
          value={`${printing.length} ${printing.length === 1 ? "person" : "people"} · ${pagesLine(pages)}`}
          open={peopleOpen}
          onToggle={() => setPeopleOpen((open) => !open)}
          divided={false}
        >
          <View className="-mx-4">
            {printing.map((member, index) => (
              <MemberRow key={member.userId} member={member} isHostRow={member.userId === group?.host.id} divided={index > 0} onManage={null} showPaidBack={false} />
            ))}
          </View>
        </ExpressRow>
        {payShut ? (
          <ExpressRow icon={Wallet} title="Pay with" value="Not yet" trailing={<Text className="text-body text-text-muted">Not yet</Text>} />
        ) : (
          <ExpressRow icon={Wallet} title="Pay with" value={payValue} onToggle={() => setSheet("pay")} />
        )}
        {quote ? (
          <View className="gap-1 border-t border-outline-subtle px-4 pb-3 pt-3">
            <MoneyLine label="Printing" value={quote.clientItemSubtotalMinor != null ? api.formatPhp(quote.clientItemSubtotalMinor) : "—"} />
            {group?.fulfillmentMode === "delivery" ? <MoneyLine label="Delivery, once" value={quote.deliveryFeeMinor != null ? api.formatPhp(quote.deliveryFeeMinor) : "—"} /> : null}
            {memberPerkOf(quote) > 0 ? (
              <MoneyLine label={memberPerkLabel(quote)} value={`−${api.formatPhp(memberPerkOf(quote))}`} off />
            ) : null}
            {voucherOff > 0 ? (
              <View className="flex-row items-center justify-between py-0.5">
                <Text className="min-w-0 flex-1 text-body text-text-secondary" numberOfLines={1}>
                  {voucherDisplayName(quote.voucher?.name)}
                </Text>
                <Text className="text-body text-success">−{api.formatPhp(voucherOff)}</Text>
                <Pressable onPress={() => void removeVoucher()} accessibilityRole="button" accessibilityLabel="Remove voucher" className="gg-touch items-center justify-center">
                  <X size={16} color={colors.textMuted} strokeWidth={2} aria-hidden />
                </Pressable>
              </View>
            ) : null}
            <View className="my-1 h-px bg-outline-subtle" />
            <MoneyLine label="Total" value={quote.totalMinor != null ? api.formatPhp(quote.totalMinor) : "—"} strong />
            <MemberPerkNote source={quote} />
            {voucherOff > 0 ? null : (
              <View className="mt-3 border-t border-outline-subtle pt-3">
                <VoucherCodeField onSubmit={applyCode} label="Voucher code" />
              </View>
            )}
          </View>
        ) : (
          <View className="flex-row items-center gap-3 border-t border-outline-subtle px-4 py-3">
            <Receipt size={18} color={colors.textSecondary} strokeWidth={2} aria-hidden />
            <Text className="min-w-0 flex-1 text-body text-text-secondary">
              {preparing ? "Pricing everyone's files…" : pickup ? "Choose a shop to see the total." : "Not priced yet."}
            </Text>
          </View>
        )}
      </View>

      <Text className="text-caption text-text-muted">
        {group ? `Each person pays you back what their row says, in cash or by e-wallet, outside the app. GRIDGO only collects from you, ${firstName(group.host.name)}.` : ""}
      </Text>

      <ArtworkRightsBox scope={owner} disabled={placing} onOpen={(href: Href) => router.push(href)} />

      <PayWithSheet
        open={sheet === "pay" && !payShut}
        onClose={closeSheet("pay")}
        onShowQr={() => setSheet("qr")}
        proof={proof}
        cash={cash}
        amountMinor={amountMinor}
      />
      <QrPaySheet
        open={sheet === "qr" && amountMinor != null}
        onClose={closeSheet("qr", "pay")}
        downpaymentMinor={amountMinor}
        downpaymentPercent={100}
        imageUrl={paymentQrFromSettings(settings)?.imageUrl}
      />
    </FormScreen>
  );
}
