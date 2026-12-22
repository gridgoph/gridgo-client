import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { FormScreen } from "@/components/FormScreen";
import { ClaimOutcome, InviteFriendCard, RedeemOfferCard } from "@/components/LaunchOfferCards";
import { PrintSticker } from "@/components/PrintSticker";
import { SkeletonBlock } from "@/components/Skeleton";
import { VoucherCodeField } from "@/components/VoucherCodeField";
import { TicketAction, VoucherTicket } from "@/components/VoucherTicket";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useServerNow, useWalletOnResume } from "@/hooks/useVoucherClock";
import {
  VOUCHER_TERMS,
  WALLET_TAB_LABEL,
  WALLET_TABS,
  voucherState,
  voucherTitle,
  walletTab,
  walletTabOf,
  type WalletTab,
} from "@/lib/vouchers";
import { claimOffer } from "@/lib/promotions";
import { cartIsOpen, useCart } from "@/store/cart";
import { usePromotions } from "@/store/promotions";
import { useVouchers } from "@/store/vouchers";

/**
 * Account → Vouchers: the wallet (gridgo-api#204).
 *
 * An unclaimed launch offer first, then a Founder's friend invite, then code
 * entry, because the person most likely to open this screen with nothing in
 * it is a tester holding a code. Then the vouchers, by where they
 * stand — Available, Used, Expired — soonest to expire first, each a ticket
 * with its exact expiry and a live countdown. "Use now" does not spend
 * anything: it opens the order the voucher will come off, where GRIDGO
 * applies it.
 */
export default function VouchersScreen() {
  const router = useRouter();
  const list = useVouchers((state) => state.list);
  const loading = useVouchers((state) => state.loading);
  const error = useVouchers((state) => state.error);
  const load = useVouchers((state) => state.load);
  const addCode = useVouchers((state) => state.addCode);
  const cartId = useCart((state) => state.cartId);
  const basketOpen = useCart(cartIsOpen);
  const loadCart = useCart((state) => state.load);
  const [tab, setTab] = useState<WalletTab>("available");
  const now = useServerNow(30_000);

  const promotions = usePromotions((state) => state.data);
  const loadPromotions = usePromotions((state) => state.load);
  const offer = claimOffer(promotions);

  const read = useCallback(() => {
    void load();
    void loadPromotions();
  }, [load, loadPromotions]);
  // "Use now" decides between checkout and a new job on what is in the basket,
  // so read it fresh rather than trust a remembered id.
  useFocusEffect(useCallback(() => void loadCart(), [loadCart]));
  useFocusEffect(read);
  // A claim's outcome belongs to the visit it happened in.
  useFocusEffect(useCallback(() => () => usePromotions.getState().clearClaimNotice(), []));
  useWalletOnResume(read);
  useLiveRefresh(["notifications", "identity"], read, { refreshOnFocus: false });

  const vouchers = list ? walletTab(list.vouchers, tab, now) : [];
  const counts = Object.fromEntries(
    WALLET_TABS.map((name) => [name, list ? walletTab(list.vouchers, name, now).length : 0]),
  ) as Record<WalletTab, number>;

  // A basket with something in it is where it comes off; otherwise start one.
  // An empty or finished basket counts as none (gridgoph/gridgo-client#250).
  const openOrder = () => router.push(basketOpen ? "/checkout" : "/request/category");

  return (
    <FormScreen overScrollMode="never">
      <View className="gg-page gap-4 pb-10 pt-3">
        {/*
          The launch offers lead (gridgo-api#315): an unclaimed Founding 30 or
          Friend Pass is the one thing on this screen worth acting on first,
          and a Founder's invite sits beside the voucher it came with.
        */}
        {offer ? <RedeemOfferCard offer={offer} /> : null}
        <ClaimOutcome />
        <InviteFriendCard />

        <View className="gg-card gap-3">
          <VoucherCodeField
            label="Have a voucher code?"
            onSubmit={async (code) => {
              const outcome = await addCode(code);
              if (outcome.ok) setTab(walletTabOf(outcome.voucher, now));
              return outcome.ok;
            }}
          />
        </View>

        <View className="gap-4">
          <View accessibilityRole="tablist" className="flex-row flex-wrap gap-1 rounded-card bg-surface-variant p-1">
            {WALLET_TABS.map((name) => {
              const selected = name === tab;
              return (
                <Pressable
                  key={name}
                  onPress={() => setTab(name)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  accessibilityLabel={list ? `${WALLET_TAB_LABEL[name]}, ${counts[name]}` : WALLET_TAB_LABEL[name]}
                  className={`gg-touch grow items-center justify-center rounded-card px-2 py-1.5 ${selected ? "bg-action-yellow" : ""}`}
                  style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
                >
                  {list ? (
                    <Text className={selected ? "text-button text-action-yellow-on" : "text-button text-text-primary"}>
                      {counts[name]}
                    </Text>
                  ) : null}
                  <Text className={selected ? "text-center text-caption font-medium text-action-yellow-on" : "text-center text-caption font-medium text-text-secondary"}>
                    {WALLET_TAB_LABEL[name]}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {error && list ? <ErrorState label="Couldn’t refresh vouchers" body={error} onRetry={read} /> : null}
          {error && !list ? (
            <ErrorState label="Vouchers not loaded" body={error} onRetry={read} />
          ) : !list && loading ? (
            <View className="gap-3" accessibilityLabel="Loading your vouchers">
              <SkeletonBlock className="h-32 w-full rounded-card" />
              <SkeletonBlock className="h-32 w-full rounded-card" />
            </View>
          ) : vouchers.length ? (
            <View className="gap-3">
              {vouchers.map((voucher) => {
                const state = voucherState(voucher, now, cartId);
                const usable = state.kind === "ready" || (state.kind === "held" && state.onThisBasket);
                return (
                  <VoucherTicket
                    key={voucher.id}
                    voucher={voucher}
                    cartId={cartId}
                    action={
                      usable ? (
                        <TicketAction
                          label={state.kind === "held" ? "Go to your order" : "Use now"}
                          accessibilityLabel={
                            state.kind === "held" ? "Go to your order" : `Use ${voucherTitle(voucher)} now`
                          }
                          onPress={openOrder}
                        />
                      ) : undefined
                    }
                  />
                );
              })}
            </View>
          ) : list ? (
            <EmptyState
              {...EMPTY[tab]}
              illustration={<PrintSticker name="gift" size={54} />}
              onAction={tab === "available" ? () => router.push("/request/category") : undefined}
            />
          ) : null}

        </View>

        <Text className="text-caption text-text-muted">{VOUCHER_TERMS}</Text>
      </View>
    </FormScreen>
  );
}

const EMPTY: Record<WalletTab, { title: string; body: string; actionLabel?: string }> = {
  available: {
    title: "No vouchers to use",
    body: "Enter a code above or check back for offers. You can apply a voucher at checkout.",
    actionLabel: "Start a print job",
  },
  used: { title: "Nothing used yet", body: "Vouchers you have used on an order are kept here." },
  expired: { title: "Nothing expired", body: "A voucher that runs out before it is used moves here." },
};
