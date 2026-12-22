import { Check, CircleSlash, House, Info, Lock, MessageCircleQuestion, Moon, ShieldCheck, Star, X } from "lucide-react-native";
import { Image } from "expo-image";
import { useState, type ReactNode } from "react";
import type { Href } from "expo-router";
import { Platform, Text, View } from "react-native";

import { KnockBlock, KnockRefusal, useKnockView } from "@/components/express/KnockBlock";
import { PaymentNotice } from "@/components/express/PaymentNotice";
import { ArtworkRightsBox } from "@/components/legal/ArtworkRightsBox";

import { PrintSticker } from "@/components/PrintSticker";
import { Pressable } from "@/components/Pressable";
import { ServiceFeeRow } from "@/components/ServiceFeeRow";
import { Sheet } from "@/components/Sheet";
import { useThemeColors } from "@/hooks/useTheme";
import type { ExpressShop } from "@/lib/api";
import { distanceLabel, pickupWalkWords, type ExpressFulfilment } from "@/lib/express";
import type { DeliveryPause } from "@/lib/gridgoHours";
import { isHomePrinter } from "@/lib/homePrinter";
import { knockOpensWords } from "@/lib/knock";
import { PHOTO_CACHE_POLICY, photoSource, photoVariant } from "@/lib/photoLinks";
import {
  ASK_THIS_SHOP,
  cardFacts,
  cardPriceWords,
  cardTotal,
  closedHoursLine,
  closedWords,
  deliveryMinimumWords,
  FINDING_PRICE,
  homeArea,
  homeDistanceWords,
  initials,
  isOpenPrinter,
  isPricePending,
  isUnderDeliveryMinimum,
  isVerifiedPrinter,
  MINIMUM_WAYS_LINE,
  paymentOpening,
  pinPesos,
  topShopLabel,
  unavailableWords,
} from "@/lib/printerMap";
import { expressSplit, quoteDiscounts, type ExpressSplit } from "@/lib/expressMoneySplit";
import { EXPRESS_LINK_NOT_ASKED } from "@/lib/expressDesignLinks";
import { EXPRESS_SERVICE_FEE_INCLUDED_LABEL, EXPRESS_SERVICE_FEE_LABEL, expressShowsServiceFee } from "@/lib/serviceFee";
import { useArtworkRights } from "@/store/artworkRights";
import { useExpress } from "@/store/express";

/** The small blue tick a verified printer carries, on its logo or house. */
function Tick({ size = 18 }: { size?: number }) {
  const colors = useThemeColors();
  return (
    <View
      className="absolute items-center justify-center rounded-pill border-2 border-surface bg-verified-tick"
      style={{ right: -3, bottom: -3, width: size, height: size }}
    >
      <Check size={size * 0.55} color={colors.printerMarkInk} strokeWidth={3.5} aria-hidden />
    </View>
  );
}

/** The shop's logo, else its initials on yellow. Never a photo backdrop. */
function ShopMark({ card, muted = false }: { card: ExpressShop; muted?: boolean }) {
  const { url, cacheKey } = photoVariant(card.logo, "thumb");
  const [failed, setFailed] = useState(false);
  // React Native 0.86 native takes filter arrays; react-native-web takes CSS filter strings.
  const greyscale = muted
    ? Platform.OS === "web"
      ? ({ filter: "grayscale(1)" } as Record<string, unknown>)
      : { filter: [{ grayscale: 1 }] }
    : null;
  return (
    <View className="h-14 w-14">
      {url && !failed ? (
        // The filter sits on a plain view: expo-image is not React Native's
        // Image, and the logo is cached under its copy key so a re-read of the
        // shops (every map refresh signs the link afresh) is not a download.
        <View testID="shop-mark-logo-frame" className="h-14 w-14 overflow-hidden rounded-pill bg-surface-variant" style={greyscale ?? undefined}>
          <Image
            testID="shop-mark-logo"
            source={photoSource(url, cacheKey)}
            cachePolicy={PHOTO_CACHE_POLICY}
            contentFit="cover"
            onError={() => setFailed(true)}
            accessibilityIgnoresInvertColors
            style={{ width: 56, height: 56, borderRadius: 999 }}
          />
        </View>
      ) : (
        // A shop that cannot take the job is never drawn in the yellow a pick wears.
        <View className={muted ? "h-14 w-14 items-center justify-center rounded-pill bg-surface-variant" : "h-14 w-14 items-center justify-center rounded-pill bg-action-yellow"}>
          <Text className={muted ? "text-h3 text-text-muted" : "text-h3 text-action-yellow-on"}>{initials(card.name)}</Text>
        </View>
      )}
      {isVerifiedPrinter(card) ? <Tick /> : null}
    </View>
  );
}

/**
 * Explainer panel for what "Verified shop" means (gridgo-api#597, report
 * 229EE573). Opened from the small "i" beside "Verified shop" on a shop card.
 */
export function VerifiedShopSheet({
  open,
  shopName,
  onClose,
}: {
  open: boolean;
  shopName: string;
  onClose: () => void;
}) {
  // Mount `<Sheet>` only after the first tap so closed cards render with no
  // safe-area context dependency and still animate smoothly on close.
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  if (!mounted) return null;
  return <VerifiedShopSheetBody open={open} shopName={shopName} onClose={onClose} />;
}

function VerifiedShopSheetBody({
  open,
  shopName,
  onClose,
}: {
  open: boolean;
  shopName: string;
  onClose: () => void;
}) {
  const colors = useThemeColors();
  const points = [
    { icon: ShieldCheck, text: "Approved by GRIDGO's team" },
    { icon: Star, text: "Rated by GRIDGO clients" },
    { icon: Lock, text: "Your payment is held by GRIDGO until you get your prints" },
  ];
  return (
    <Sheet open={open} onClose={onClose} title="Verified shop" header="grabber">
      <View className="gap-4 px-6 pb-2 pt-2">
        <View className="flex-row items-center gap-3">
          <View className="h-10 w-10 items-center justify-center rounded-pill bg-verified-tick">
            <Check size={20} color={colors.printerMarkInk} strokeWidth={3.25} aria-hidden />
          </View>
          <View className="min-w-0 flex-1">
            <Text accessibilityRole="header" className="text-h2 text-text-primary">
              Verified shop
            </Text>
            <Text className="text-body text-text-secondary" numberOfLines={1}>
              {shopName}
            </Text>
          </View>
        </View>
        <View className="gap-3">
          {points.map(({ icon: Icon, text }) => (
            <View key={text} className="flex-row items-start gap-3">
              <View className="mt-0.5 h-6 w-6 items-center justify-center rounded-pill bg-surface-variant">
                <Icon size={14} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
              </View>
              <Text className="min-w-0 flex-1 text-body-lg text-text-primary">{text}</Text>
            </View>
          ))}
        </View>
        <View className="rounded-field bg-surface-variant px-3.5 py-2.5">
          <Text className="text-body text-text-secondary">
            Shops without the blue tick are new on GRIDGO and still being reviewed
          </Text>
        </View>
        <Pressable onPress={onClose} accessibilityRole="button" className="gg-btn-primary">
          <Text className="text-button text-action-yellow-on">Got it</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

/** "Verified shop" with a small "i" button, or plain "Shop" when not yet approved. */
function VerifiedLabel({ verified, onExplain }: { verified: boolean; onExplain: () => void }) {
  const colors = useThemeColors();
  if (!verified) return <Text className="text-body text-text-secondary">Shop</Text>;
  return (
    <Pressable
      onPress={onExplain}
      accessibilityRole="button"
      accessibilityLabel="Verified shop. What Verified means"
      hitSlop={10}
      className="flex-row items-center gap-1"
    >
      <Text className="text-body text-text-secondary">Verified shop</Text>
      <Info size={14} color={colors.textMuted} strokeWidth={2} aria-hidden />
    </Pressable>
  );
}

/** "TOP SHOP · NOV" on a printer that earned last month's award (862A3564). */
function TopShopBadge({ card }: { card: ExpressShop }) {
  const label = topShopLabel(card);
  if (!label) return null;
  return (
    <View className="rounded-sm bg-action-yellow px-1.5 py-0.5" accessible accessibilityLabel={label.replace("·", ",")}>
      <Text className="text-caption font-bold text-action-yellow-on">{label}</Text>
    </View>
  );
}

function CloseButton({ onPress }: { onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Close"
      className="gg-touch items-center justify-center"
    >
      <View className="h-9 w-9 items-center justify-center rounded-pill bg-surface-variant">
        <X size={18} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
      </View>
    </Pressable>
  );
}

/** The stars on a card; a tap opens the shop's ratings (report 18CA1296). */
function Rating({ card, onPress }: { card: ExpressShop; onPress?: () => void }) {
  const colors = useThemeColors();
  // GRIDGO sends a rating only from five reviews up: never draw a zero.
  if (!card.rating) return null;
  const stars = (
    <View className="flex-row items-center gap-1">
      <Star size={13} color={colors.textPrimary} fill={colors.textPrimary} strokeWidth={2} aria-hidden />
      <Text className="text-body font-bold text-text-primary">{card.rating.average.toFixed(1)}</Text>
      <Text className="text-body text-text-secondary">({card.rating.count})</Text>
    </View>
  );
  if (!onPress) return stars;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${card.rating.average.toFixed(1)} stars, ${card.rating.count} ratings. See ratings`}
      hitSlop={10}
    >
      {stars}
    </Pressable>
  );
}

/** GRIDGO's Deliver minimum and the map's two ways on from under it. */
export type DeliveryMinimumWays = {
  minimumMinor: number;
  onPickup: () => void;
  onAddPages: () => void;
};

/**
 * Under the Deliver minimum (gridgo-client#574): the minimum as GRIDGO sends
 * it, then Pick up and Go back and add pages, the map's existing ways on.
 */
export function DeliveryMinimumNotice({ minimumMinor, line, onPickup, onAddPages }: DeliveryMinimumWays & { line: string }) {
  return (
    <View className="gap-4">
      <View className="flex-row gap-3 rounded-card bg-notice-tint p-4" accessibilityRole="alert">
        <View className="h-8 w-8 items-center justify-center rounded-pill bg-notice-ink">
          <Text className="text-body-lg font-bold text-surface">!</Text>
        </View>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="text-body-lg font-bold text-notice-ink">{deliveryMinimumWords(minimumMinor)}</Text>
          <Text className="text-body text-notice-ink">{line}</Text>
        </View>
      </View>
      <Pressable onPress={onPickup} accessibilityRole="button" className="gg-btn-primary">
        <Text className="text-button text-action-yellow-on">Switch to Pick up · no minimum</Text>
      </Pressable>
      <Pressable onPress={onAddPages} accessibilityRole="button" className="gg-touch items-center justify-center">
        <Text className="text-body-lg font-medium text-text-secondary underline">Go back and add pages</Text>
      </Pressable>
    </View>
  );
}

/** The minimum notice in place of Send, for a card GRIDGO marked under it; null otherwise. */
function cardMinimum(card: ExpressShop, fulfilment: ExpressFulfilment, minimum: DeliveryMinimumWays | null | undefined) {
  return minimum && fulfilment === "delivery" && isUnderDeliveryMinimum(card) ? (
    <DeliveryMinimumNotice {...minimum} line={MINIMUM_WAYS_LINE} />
  ) : null;
}

/** Why a pending card's Send is off, for a screen reader. */
export const SEND_WAITS_FOR_PRICE = "You can send once the price is ready";
/** Why Send is off while the map's printers are being read again (gridgo-client#546). */
export const SEND_WAITS_FOR_SEARCH = "You can send once the printers are updated";

function SendButton({
  card,
  fulfilment,
  onSend,
  wide,
  sending,
  held,
}: {
  card: ExpressShop;
  fulfilment: ExpressFulfilment;
  onSend: () => void;
  wide?: boolean;
  sending?: boolean;
  held?: boolean;
}) {
  // A card whose price waits on the files' preparation is never sent (gridgo-api#543),
  // nor one while the map's printers are being read again.
  const open = isOpenPrinter(card) && !isPricePending(card) && cardTotal(card) != null && !sending && !held;
  const rerouting = useExpress((state) => state.rerouteFor != null);
  const action = rerouting ? "Send order" : "Review order";
  const label = sending ? "Sending…" : isOpenPrinter(card) ? action : closedWords(card, fulfilment);
  return (
    <Pressable
      onPress={onSend}
      disabled={!open}
      accessibilityRole="button"
      accessibilityState={{ disabled: !open }}
      // "Send order, dimmed" alone does not say why (UX review of #529).
      accessibilityHint={held && !sending ? SEND_WAITS_FOR_SEARCH : isPricePending(card) && !sending ? SEND_WAITS_FOR_PRICE : undefined}
      className={`${open ? "gg-btn-primary" : "gg-btn-primary gg-disabled"} h-auto min-h-11 py-2${wide ? "" : " max-w-[52%] px-3"}`}
    >
      <Text className="shrink text-center text-button text-action-yellow-on">{label}</Text>
    </Pressable>
  );
}

/** A shop's card on the map: who, how trusted, how far, how busy, and the total. */
export function ShopCard({
  card,
  fulfilment,
  shopPrices,
  sending,
  held,
  onSend,
  onClose,
  onRatings,
  minimum,
  preview,
  onSeeShop,
}: {
  card: ExpressShop;
  fulfilment: ExpressFulfilment;
  shopPrices: boolean;
  sending?: boolean;
  /** The map's printers are being read again, or that read failed: Send waits. */
  held?: boolean;
  onSend: () => void;
  onClose: () => void;
  onRatings?: () => void;
  minimum?: DeliveryMinimumWays | null;
  /** The shop's photos, one review and See shop (shop profile, gridgo-client#560). */
  preview?: ReactNode;
  /** The name opens the shop's profile, as See shop does. */
  onSeeShop?: () => void;
}) {
  const price = cardPriceWords(card, shopPrices);
  const fee = card.quote?.gridgoFeeMinor ?? null;
  // Express names GRIDGO's fee whatever the client fee switch says (7AF18935),
  // with the quote's own parts when they add up to the total shown.
  const showFee = expressShowsServiceFee(fee);
  // Delivery and discounts are explained whatever the fee is, as on the home card;
  // a split that is only the printing would repeat the total, so it is left out.
  const split = splitWorthDrawing(cardSplit(card, fulfilment));
  const opening = paymentOpening([card], fulfilment);
  const underMinimum = cardMinimum(card, fulfilment, minimum);
  const verified = isVerifiedPrinter(card);
  const topShop = topShopLabel(card) != null;
  const [verifiedOpen, setVerifiedOpen] = useState(false);
  return (
    <View className="gap-3 rounded-card border border-outline bg-surface p-4" accessibilityLabel={`${card.name}, shop`}>
      <View className="flex-row items-center gap-3">
        <ShopMark card={card} />
        <View className="min-w-0 flex-1">
          {onSeeShop ? (
            <Pressable onPress={onSeeShop} accessibilityRole="button" accessibilityHint="Opens the shop's profile" hitSlop={6}>
              <Text className="text-h3 text-text-primary" numberOfLines={1}>
                {card.name}
              </Text>
            </Pressable>
          ) : (
            <Text className="text-h3 text-text-primary" numberOfLines={1}>
              {card.name}
            </Text>
          )}
          <View className="flex-row flex-wrap items-center gap-x-1.5">
            {topShop ? (
              <TopShopBadge card={card} />
            ) : (
              <>
                <VerifiedLabel verified={verified} onExplain={() => setVerifiedOpen(true)} />
                {card.rating ? <Text className="text-body text-text-secondary">·</Text> : null}
              </>
            )}
            <Rating card={card} onPress={onRatings} />
          </View>
        </View>
        <CloseButton onPress={onClose} />
      </View>
      <Text className="text-body text-text-secondary">{cardFacts(card, fulfilment)}</Text>
      {preview}
      <View className="flex-row items-center gap-3">
        <View className="min-w-0 flex-1 gap-0.5">
          {price.total ? (
            <Text className="text-body text-text-secondary">
              <Text className="text-h3 text-text-primary">{price.total}</Text>
              {" total"}
            </Text>
          ) : isPricePending(card) ? (
            <Text className="text-body text-text-secondary">{FINDING_PRICE}</Text>
          ) : null}
          {price.perPage ? (
            <Text className="text-body text-text-secondary">
              {price.perPage}
              {showFee ? " · shop price" : null}
            </Text>
          ) : null}
        </View>
        {underMinimum ? null : <SendButton card={card} fulfilment={fulfilment} onSend={onSend} sending={sending} held={held} />}
      </View>
      {split ? (
        <View className="gap-1 rounded-field bg-surface-variant px-3 py-2" testID="shop-card-breakdown">
          <SplitRows split={split} printingLabel={printingLabel(card, split.printingMinor, showFee ? " · shop price" : "")} />
        </View>
      ) : showFee ? (
        <View className="rounded-field bg-surface-variant px-3 py-1.5">
          <ServiceFeeRow
            label={EXPRESS_SERVICE_FEE_INCLUDED_LABEL}
            valueText={pinPesos(fee as number)}
            rateBps={null}
            divider={false}
            compact
            showInfoIcon
          />
        </View>
      ) : null}
      {opening ? <PaymentNotice opening={opening} /> : null}
      {underMinimum}
      {verified ? <VerifiedShopSheet open={verifiedOpen} shopName={card.name} onClose={() => setVerifiedOpen(false)} /> : null}
    </View>
  );
}

/**
 * One printer in the panel under the map (dev end-to-end run, 6 Dec): the
 * panel named a count and nobody behind it until a pin was tapped. A row is
 * the same choice as its pin — it opens that shop's card, where Send is.
 */
export function PrinterRow({
  card,
  fulfilment,
  shopPrices,
  deliveryMinimumMinor = null,
  onPress,
}: {
  card: ExpressShop;
  fulfilment: ExpressFulfilment;
  shopPrices: boolean;
  /** GRIDGO's Deliver minimum: a shop under it says so here, as its pin and card do (gridgo-client#574). */
  deliveryMinimumMinor?: number | null;
  onPress: () => void;
}) {
  const home = isHomePrinter(card);
  const name = home ? "Home printer" : card.name;
  const price = cardPriceWords(card, shopPrices);
  const facts = cardFacts(card, fulfilment);
  const priceWords = price.total ? `${price.total} total` : isPricePending(card) ? FINDING_PRICE : null;
  const minimum = deliveryMinimumMinor != null && fulfilment === "delivery" && isUnderDeliveryMinimum(card)
    ? deliveryMinimumWords(deliveryMinimumMinor)
    : null;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[name, priceWords, facts, minimum].filter(Boolean).join(", ")}
      accessibilityHint="Opens this printer's card"
      className="min-h-12 flex-row items-center gap-3 rounded-card border border-outline bg-surface px-3 py-2"
    >
      {home ? <PrintSticker name="pin" size={40} /> : <ShopMark card={card} />}
      <View className="min-w-0 flex-1 gap-1">
        <View className="flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <Text className="min-w-0 shrink text-body-lg font-bold text-text-primary">{name}</Text>
          {priceWords ? (
            <Text className={price.total ? "text-body-lg font-bold text-text-primary" : "text-caption text-text-secondary"}>
              {price.total ?? priceWords}
              {price.total ? <Text className="text-caption font-medium text-text-secondary"> total</Text> : null}
            </Text>
          ) : null}
        </View>
        {facts ? <Text className="text-body text-text-secondary" textBreakStrategy="balanced">{facts}</Text> : null}
        {minimum ? <Text className="text-caption font-medium text-text-primary">{minimum}</Text> : null}
      </View>
    </Pressable>
  );
}

function Tag({ label, tone }: { label: string; tone: "home" | "info" }) {
  return (
    <View className={tone === "home" ? "rounded-pill bg-printer-home-tint px-3 py-1" : "rounded-pill bg-surface-variant px-3 py-1"}>
      <Text className={tone === "home" ? "text-body font-bold text-printer-home-ink" : "text-body font-bold text-info"}>{label}</Text>
    </View>
  );
}

/**
 * A card's quote split into the parts its total is made of, or null when a
 * part is missing or they do not add up (then the card says the total alone).
 */
function splitWorthDrawing(split: ExpressSplit | null): ExpressSplit | null {
  if (!split) return null;
  const more = split.feeMinor > 0 || split.extrasMinor > 0 || split.deliveryMinor > 0 || split.discounts.length > 0;
  return more ? split : null;
}

function cardSplit(card: ExpressShop, fulfilment: ExpressFulfilment): ExpressSplit | null {
  const quote = card.quote;
  if (!quote) return null;
  return expressSplit({
    printingMinor: quote.printingMinor,
    feeMinor: quote.gridgoFeeMinor,
    deliveryMinor: fulfilment === "delivery" ? (quote.deliveryFeeMinor ?? card.deliveryFeeMinor ?? null) : null,
    discounts: quoteDiscounts(quote),
    totalMinor: cardTotal(card),
  });
}

/** "18 pages × ₱3" when every page costs the same and makes up the printing, else "Printing". */
function printingLabel(card: ExpressShop, printingMinor: number, suffix = ""): string {
  const pages = card.price?.printedPages ?? null;
  const perPage = card.price?.perPageMinor ?? null;
  return pages && perPage && !card.price?.perPageMixed && pages * perPage === printingMinor
    ? `${pages} ${pages === 1 ? "page" : "pages"} × ${pinPesos(perPage)}${suffix}`
    : `Printing${suffix}`;
}

/** Printing, GRIDGO's fee (above zero only), delivery and discounts: the parts of the total. */
function SplitRows({ split, printingLabel: label }: { split: ExpressSplit; printingLabel: string }) {
  return (
    <>
      <BreakdownRow label={label} value={pinPesos(split.printingMinor)} />
      {split.extrasMinor > 0 ? <BreakdownRow label="Extras" value={pinPesos(split.extrasMinor)} /> : null}
      {expressShowsServiceFee(split.feeMinor) ? (
        <ServiceFeeRow
          label={EXPRESS_SERVICE_FEE_LABEL}
          valueText={pinPesos(split.feeMinor)}
          rateBps={null}
          divider={false}
          compact
          showInfoIcon
        />
      ) : null}
      {split.deliveryMinor > 0 ? <BreakdownRow label="Delivery" value={pinPesos(split.deliveryMinor)} /> : null}
      {split.discounts.map((row) => (
        <BreakdownRow key={row.label} label={row.label} value={`−${pinPesos(row.minor)}`} />
      ))}
    </>
  );
}

function BreakdownRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Text className={strong ? "text-body-lg font-bold text-text-primary" : "text-body text-text-secondary"}>{label}</Text>
      <Text className={strong ? "text-body-lg font-bold text-text-primary" : "text-body text-text-secondary"}>{value}</Text>
    </View>
  );
}

/**
 * A home printer's card: its barangay and a rounded distance, never a person,
 * a street or a pin, and what it costs. The breakdown shows whenever the
 * quote's parts add up to its total, the fee row only when the fee is above
 * zero; the total is the quote's own.
 */
export function HomeCard({
  card,
  fulfilment,
  revealedOn,
  sending,
  held,
  onSend,
  onClose,
  onRatings,
  minimum,
}: {
  card: ExpressShop;
  fulfilment: ExpressFulfilment;
  revealedOn: "accept" | "payment";
  sending?: boolean;
  /** The map's printers are being read again, or that read failed: Send waits. */
  held?: boolean;
  onSend: () => void;
  onClose: () => void;
  onRatings?: () => void;
  minimum?: DeliveryMinimumWays | null;
}) {
  const colors = useThemeColors();
  const total = cardTotal(card);
  const underMinimum = cardMinimum(card, fulfilment, minimum);
  const split = cardSplit(card, fulfilment);
  const opening = paymentOpening([card], fulfilment);
  const qrOnly = (card.paymentMethods ?? []).length > 0 && !(card.paymentMethods ?? []).includes("cash");
  const verified = isVerifiedPrinter(card);
  const after =
    revealedOn === "accept"
      ? "This printer works from home. You see the pickup point only after they accept, and it hides again after pickup."
      : "This printer works from home. You see the pickup point once your payment is confirmed, and it hides again after pickup.";
  return (
    <View className="gap-3 rounded-card border border-outline bg-surface p-4" accessibilityLabel="Home printer">
      <View className="flex-row items-start gap-3">
        <View className="h-16 w-16">
          <View className="h-16 w-16 items-center justify-center rounded-card bg-printer-home">
            <House size={30} color={colors.printerMarkInk} strokeWidth={2.25} aria-hidden />
          </View>
          {verified ? <Tick size={22} /> : null}
        </View>
        <View className="min-w-0 flex-1 gap-0.5">
          <View className="flex-row flex-wrap items-center gap-x-1.5">
            <Text className="text-h3 text-text-primary">Home printer</Text>
            <TopShopBadge card={card} />
            <Rating card={card} onPress={onRatings} />
          </View>
          <Text className="text-body text-text-secondary">{cardFacts(card, fulfilment)}</Text>
        </View>
        <CloseButton onPress={onClose} />
      </View>
      <View className="flex-row flex-wrap gap-2">
        <Tag tone="home" label={card.deliveryAvailable === false ? "Pick up only" : "Pick up or delivery"} />
        {qrOnly ? <Tag tone="home" label="QR Ph only" /> : null}
        {verified ? <Tag tone="info" label="Verified home" /> : null}
      </View>
      {total != null ? (
        <View className="gap-1.5 rounded-field bg-surface-variant px-4 py-3">
          {split ? (
            <>
              <SplitRows split={split} printingLabel={printingLabel(card, split.printingMinor)} />
              <View className="my-0.5 h-px bg-outline" />
            </>
          ) : null}
          <BreakdownRow strong label={fulfilment === "delivery" ? "Total · delivery" : "Total · pick up"} value={pinPesos(total)} />
        </View>
      ) : isPricePending(card) ? (
        <View className="rounded-field bg-surface-variant px-4 py-3">
          <Text className="text-body text-text-secondary">{FINDING_PRICE}</Text>
        </View>
      ) : null}
      <View className="flex-row items-start gap-2">
        <Lock size={15} color={colors.printerHome} strokeWidth={2.25} style={{ marginTop: 2 }} aria-hidden />
        <Text className="min-w-0 flex-1 text-body text-text-secondary">{after}</Text>
      </View>
      {opening ? <PaymentNotice opening={opening} /> : null}
      {underMinimum ?? <SendButton card={card} fulfilment={fulfilment} onSend={onSend} sending={sending} held={held} wide />}
    </View>
  );
}

/** The card for whichever kind of printer was tapped. */
export function PrinterCard(props: {
  card: ExpressShop;
  fulfilment: ExpressFulfilment;
  shopPrices: boolean;
  revealedOn: "accept" | "payment";
  sending?: boolean;
  /** The map's printers are being read again, or that read failed: Send waits. */
  held?: boolean;
  onSend: () => void;
  onClose: () => void;
  onRatings?: () => void;
  /** GRIDGO's Deliver minimum: a card under it says so in place of Send (gridgo-client#574). */
  minimum?: DeliveryMinimumWays | null;
  /** A shop card's profile preview and See shop (gridgo-client#560); home printers have none. */
  preview?: ReactNode;
  onSeeShop?: () => void;
}) {
  return isHomePrinter(props.card) ? <HomeCard {...props} /> : <ShopCard {...props} />;
}

/**
 * A shop closed only by its weekly hours or a closed day, priced behind the
 * `closedShopPrice` switch (gridgo-api#597, PR #618). Keeps the open card's
 * layout with a greyscale logo, blue verified tick, opening time with moon,
 * greyed total, and (until Knock ships) "You can order when it opens" plus
 * "Order the regular way".
 */
export function ClosedPriceCard({
  card,
  fulfilment,
  shopPrices,
  onRegular,
  regularWait = null,
  onRatings,
  onClose,
  printersRead,
}: {
  card: ExpressShop;
  fulfilment: ExpressFulfilment;
  shopPrices: boolean;
  onRegular: () => void;
  /** Why the regular way waits (an Express attempt still unsettled), with its Check again. */
  regularWait?: RegularWaitProps | null;
  onRatings?: () => void;
  onClose: () => void;
  /** The printer read this card came from (Knock, gridgo-api#583). */
  printersRead?: unknown;
}) {
  const colors = useThemeColors();
  const home = isHomePrinter(card);
  const name = home ? "Home printer" : card.name;
  const verified = isVerifiedPrinter(card);
  const topShop = topShopLabel(card) != null;
  const facts = cardFacts(card, fulfilment);
  const hoursLine = closedHoursLine(card);
  const price = cardPriceWords(card, shopPrices);
  const fee = card.quote?.gridgoFeeMinor ?? null;
  const showFee = expressShowsServiceFee(fee);
  const split = splitWorthDrawing(cardSplit(card, fulfilment));
  const regularBlocked = regularWait?.blocked ?? null;
  const [verifiedOpen, setVerifiedOpen] = useState(false);
  const knock = useKnockView(card, printersRead);
  const regular =
    regularWait && regularBlocked ? (
      <RegularWait {...regularWait} />
    ) : (
      <Pressable onPress={onRegular} accessibilityRole="button" className="gg-btn-secondary">
        <Text className="text-button text-text-primary">Order the regular way</Text>
      </Pressable>
    );

  return (
    <View className="gap-3 rounded-card border border-outline bg-surface p-4" accessibilityLabel={`${name}, closed for its hours`}>
      <View className="flex-row items-center gap-3">
        {home ? (
          <View className="h-14 w-14">
            <View className="h-14 w-14 items-center justify-center rounded-card bg-surface-variant">
              <House size={26} color={colors.textMuted} strokeWidth={2.25} aria-hidden />
            </View>
            {verified ? <Tick /> : null}
          </View>
        ) : (
          <ShopMark card={card} muted />
        )}
        <View className="min-w-0 flex-1">
          <Text className="text-h3 text-text-primary" numberOfLines={1}>
            {name}
          </Text>
          <View className="flex-row flex-wrap items-center gap-x-1.5">
            {home ? (
              <Text className="text-body text-text-secondary">{verified ? "Verified home" : "Home printer"}</Text>
            ) : topShop ? (
              <TopShopBadge card={card} />
            ) : (
              <>
                <VerifiedLabel verified={verified} onExplain={() => setVerifiedOpen(true)} />
                {card.rating ? <Text className="text-body text-text-secondary">·</Text> : null}
              </>
            )}
            <Rating card={card} onPress={onRatings} />
          </View>
        </View>
        <CloseButton onPress={onClose} />
      </View>

      {facts ? <Text className="text-body text-text-secondary">{facts}</Text> : null}

      <View className="flex-row items-center gap-1.5" accessible accessibilityLabel={hoursLine}>
        <Moon size={15} color={colors.textMuted} strokeWidth={2.25} aria-hidden />
        <Text className="min-w-0 flex-1 text-body text-text-secondary">{hoursLine}</Text>
      </View>

      <View className="gap-0.5">
        {price.total ? (
          <Text className="text-body text-text-muted">
            <Text className="text-h3 text-text-muted">{price.total}</Text>
            {" total"}
          </Text>
        ) : isPricePending(card) ? (
          <Text className="text-body text-text-muted">{FINDING_PRICE}</Text>
        ) : null}
        {price.perPage ? (
          <Text className="text-body text-text-muted">
            {price.perPage}
            {showFee ? " · shop price" : null}
          </Text>
        ) : null}
        {knock ? null : <Text className="text-caption text-text-muted">You can order when it opens</Text>}
      </View>

      {split ? (
        <View className="gap-1 rounded-field bg-surface-variant px-3 py-2" testID="closed-shop-card-breakdown">
          <SplitRows split={split} printingLabel={printingLabel(card, split.printingMinor, showFee ? " · shop price" : "")} />
        </View>
      ) : showFee ? (
        <View className="rounded-field bg-surface-variant px-3 py-1.5">
          <ServiceFeeRow
            label={EXPRESS_SERVICE_FEE_INCLUDED_LABEL}
            valueText={pinPesos(fee as number)}
            rateBps={null}
            divider={false}
            compact
            showInfoIcon
          />
        </View>
      ) : null}

      {knock ? (
        <KnockBlock card={card} view={knock} regular={regular} onTryAnother={onClose} printersRead={printersRead} />
      ) : (
        <>
          <KnockRefusal supplierId={card.supplierId} printersRead={printersRead} />
          {regular}
        </>
      )}

      {!home && verified ? <VerifiedShopSheet open={verifiedOpen} shopName={card.name} onClose={() => setVerifiedOpen(false)} /> : null}
    </View>
  );
}

/**
 * A greyed shop (gridgo-client#498): approved and live, but it cannot take
 * this Express order. It says why in one plain line and offers the regular
 * way to order. It is never priced and has no Send.
 */
export function UnavailableCard({
  card,
  onRegular,
  regularWait = null,
  onClose,
  pause = null,
  printersRead,
}: {
  card: ExpressShop;
  /** GRIDGO's delivery not running, on Deliver (C12). */
  pause?: DeliveryPause | null;
  onRegular: () => void;
  /** Why the regular way waits (an Express attempt still unsettled), with its Check again. */
  regularWait?: RegularWaitProps | null;
  onClose: () => void;
  /** The printer read this card came from (Knock, gridgo-api#583). */
  printersRead?: unknown;
}) {
  const regularBlocked = regularWait?.blocked ?? null;
  const colors = useThemeColors();
  const home = isHomePrinter(card);
  const name = home ? "Home printer" : card.name;
  const knock = useKnockView(card, printersRead);
  // CEO screen 1: a knockable shop says when it opens beside its distance.
  const opens = knock ? knockOpensWords(card) : null;
  const where = home
    ? [homeArea(card), homeDistanceWords(card.distanceMeters), opens]
    : ["Shop", distanceLabel(card.distanceMeters), opens];
  const why = unavailableWords(card, pause);
  // Once knocked or answered, the knock's own box says where it stands.
  const showWhy = !knock || knock.kind === "ready" || knock.kind === "soon" || knock.kind === "limit";
  const regular =
    regularWait && regularBlocked ? (
      <RegularWait {...regularWait} />
    ) : (
      <Pressable onPress={onRegular} accessibilityRole="button" className="gg-btn-secondary">
        <Text className="text-button text-text-primary">Order the regular way</Text>
      </Pressable>
    );
  return (
    <View className="gap-3 rounded-card border border-outline bg-surface p-4" accessibilityLabel={`${name}, can't take this Express order`}>
      <View className="flex-row items-center gap-3">
        {/* Muted, so it never reads as a printer to pick. */}
        {home ? (
          <View className="h-14 w-14 items-center justify-center rounded-card bg-surface-variant">
            <House size={26} color={colors.textMuted} strokeWidth={2.25} aria-hidden />
          </View>
        ) : (
          <View style={photoVariant(card.logo, "thumb").url ? { opacity: 0.45 } : undefined}>
            <ShopMark card={{ ...card, verificationLevel: "starter", verified: false }} muted />
          </View>
        )}
        <View className="min-w-0 flex-1">
          {/* The name wraps too: "Dara Bluepr…" on a 320 dp phone left the client guessing which shop. */}
          <Text className="text-h3 text-text-secondary" numberOfLines={2}>
            {name}
          </Text>
          {/* The opening time wraps rather than cut to "Opens Mon 8:…" on a 390 pt phone. */}
          <Text className="text-body text-text-muted" numberOfLines={opens ? 2 : 1}>
            {where.filter(Boolean).join(" · ")}
          </Text>
        </View>
        <CloseButton onPress={onClose} />
      </View>
      {showWhy ? (
        <View className="flex-row items-center gap-2 rounded-field bg-surface-variant px-3 py-2.5" accessible accessibilityLabel={knock ? why : `Unavailable for Express. ${why}`}>
          {knock ? (
            <Moon size={16} color={colors.textSecondary} strokeWidth={2.25} aria-hidden />
          ) : (
            <CircleSlash size={16} color={colors.textSecondary} strokeWidth={2.25} aria-hidden />
          )}
          <Text className="min-w-0 flex-1 text-body text-text-primary">{why}</Text>
        </View>
      ) : null}
      {knock ? (
        <KnockBlock card={card} view={knock} regular={regular} onTryAnother={onClose} printersRead={printersRead} />
      ) : (
        <>
          <KnockRefusal supplierId={card.supplierId} printersRead={printersRead} />
          {regular}
        </>
      )}
    </View>
  );
}

/**
 * An Ask price shop's card (gridgo-api#530): who it is, whether it is open
 * and how far, and "Ask this shop". It has no price, so none is shown: the
 * shop has a minute to send its own, and the client agrees before paying.
 * A fresh request carries the artwork rights tick, because Pay is skipped.
 */
export function AskPriceCard({
  card,
  fulfilment,
  rightsScope,
  sending,
  held,
  error,
  onAsk,
  onOpenPolicy,
  onClose,
}: {
  /** The map's printers are being read again, or that read failed: Ask waits (gridgo-client#546). */
  held?: boolean;
  card: ExpressShop;
  fulfilment: ExpressFulfilment;
  /** The rights tick's scope; null when the request already carries it (a reroute). */
  rightsScope: string | null;
  sending?: boolean;
  error?: string | null;
  onAsk: () => void;
  onOpenPolicy: (href: Href) => void;
  onClose: () => void;
}) {
  const colors = useThemeColors();
  const home = isHomePrinter(card);
  const name = home ? "Home printer" : card.name;
  const open = isOpenPrinter({ ...card, selectable: true });
  const rights = useArtworkRights((state) => (rightsScope ? state.agreed[rightsScope] === true : true));
  // A price request keeps no design link: said here, where the client asks.
  const hasLinks = useExpress((state) => state.links.length > 0);
  const facts = [
    open ? "Open now" : closedWords(card, fulfilment),
    home ? homeDistanceWords(card.distanceMeters) : distanceLabel(card.distanceMeters),
    !home ? pickupWalkWords({ fulfilment, distanceMeters: card.distanceMeters, walkingTimeMinutes: card.walkingTimeMinutes }) : null,
  ].filter(Boolean).join(" · ");
  // GRIDGO sends the delivery fare on its own; only the printing price waits on the shop (EXPRESS_API.md, Ask price).
  const fare = fulfilment === "delivery" && typeof card.deliveryFareMinor === "number" ? card.deliveryFareMinor : null;
  const priceLine = fare != null ? `Delivery ${pinPesos(fare)}. ${ASK_PRICE_LINE}` : ASK_PRICE_LINE;
  const ready = open && rights && !sending && !held;
  return (
    <View className="gap-3 rounded-card border border-outline bg-surface p-4" accessibilityLabel={`${name}, no price yet`}>
      <View className="flex-row items-center gap-3">
        <ShopMark card={card} />
        <View className="min-w-0 flex-1">
          {/* Two lines each: at large text one line cut the shop's name and its distance. */}
          <Text className="text-h3 text-text-primary" numberOfLines={2}>
            {name}
          </Text>
          <Text className="text-body text-text-secondary" numberOfLines={2}>
            {facts}
          </Text>
        </View>
        <CloseButton onPress={onClose} />
      </View>
      <View className="flex-row items-start gap-2 rounded-field bg-surface-variant px-3 py-2.5" accessible accessibilityLabel={`No price yet. ${priceLine}`}>
        <MessageCircleQuestion size={16} color={colors.textSecondary} strokeWidth={2.25} style={{ marginTop: 2 }} aria-hidden />
        <View className="min-w-0 flex-1">
          <Text className="text-body font-bold text-text-primary">No price yet</Text>
          <Text className="text-body text-text-secondary">{priceLine}</Text>
        </View>
      </View>
      {hasLinks ? <Text className="text-body text-text-secondary">{EXPRESS_LINK_NOT_ASKED}</Text> : null}
      {rightsScope ? <ArtworkRightsBox scope={rightsScope} onOpen={onOpenPolicy} disabled={sending} /> : null}
      {error ? (
        <Text className="text-body text-error" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Pressable
        onPress={onAsk}
        disabled={!ready}
        accessibilityRole="button"
        accessibilityState={{ disabled: !ready }}
        accessibilityHint={held && !sending ? SEND_WAITS_FOR_SEARCH : open && !rights ? "Tick that you may print these files first" : undefined}
        className={ready ? "gg-btn-primary" : "gg-btn-primary gg-disabled"}
      >
        <Text className="text-button text-action-yellow-on">{sending ? "Asking…" : open ? ASK_THIS_SHOP : closedWords(card, fulfilment)}</Text>
      </Pressable>
    </View>
  );
}

/** What an Ask price card promises, before anything is sent. */
export const ASK_PRICE_LINE = "The shop gets 1 minute to send its price for your files. You agree before you pay.";

export type RegularWaitProps = { blocked: string | null; openOrders: () => void };

/**
 * Drawn in place of "Order the regular way" while an Express request may
 * still be going through: one line and one action, Open my orders.
 */
export function RegularWait({ blocked, openOrders, center = false }: RegularWaitProps & { center?: boolean }) {
  return (
    <View className="gap-2">
      <Text className={`${center ? "text-center " : ""}text-body text-text-secondary`} accessibilityLiveRegion="polite">
        {blocked}
      </Text>
      <Pressable onPress={openOrders} accessibilityRole="button" className="gg-btn-secondary">
        <Text className="text-button text-text-primary">Open my orders</Text>
      </Pressable>
    </View>
  );
}
