import { Calendar, Clock, File, Images, MessageSquareText, Star, Truck } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { ScrollView, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  DeliveryMinimumNotice,
  RegularWait,
  SEND_WAITS_FOR_PRICE,
  SEND_WAITS_FOR_SEARCH,
  type DeliveryMinimumWays,
  type RegularWaitProps,
} from "@/components/express/PrinterCard";
import { SecondaryButton } from "@/components/SecondaryButton";
import { KnockBlock, KnockRefusal, useKnockView } from "@/components/express/KnockBlock";
import {
  PhotoRows,
  ProfileAvatar,
  ReviewStars,
  RoundClose,
  ServiceSymbol,
  VerifiedMark,
} from "@/components/express/ShopProfileParts";
import { Pressable } from "@/components/Pressable";
import { SamplePhotoViewer, type ViewerPhoto } from "@/components/SamplePhotoViewer";
import { SkeletonLine } from "@/components/Skeleton";
import { useThemeColors, useThemeName } from "@/hooks/useTheme";
import type { ExpressShop } from "@/lib/api";
import { distanceLabel, type ExpressFulfilment } from "@/lib/express";
import type { DeliveryPause } from "@/lib/gridgoHours";
import { isHomePrinter } from "@/lib/homePrinter";
import { photoVariant } from "@/lib/photoLinks";
import {
  cardTotal,
  deliveryOff,
  deliveryPauseLine,
  homeDistanceWords,
  isAskPrice,
  isClosedUnavailable,
  isExpressUnavailable,
  isOpenPrinter,
  isPricePending,
  isUnderDeliveryMinimum,
  MINIMUM_WAYS_LINE,
  SWITCH_TO_PICKUP_LINE,
} from "@/lib/printerMap";
import {
  acceptedWords,
  closedRowTitle,
  fulfilmentWords,
  headerRating,
  hoursChipWords,
  openTillWords,
  photoCaption,
  photosFor,
  profileClosed,
  profileJobWords,
  quoted,
  reviewAge,
  reviewCountWords,
  reviewerFirstName,
  serviceFromWords,
  shopProfileOn,
  weeklyHoursLine,
  type ProfileReview,
  type ProfileTab,
  type ShopProfile,
} from "@/lib/shopProfile";
import { useExpress } from "@/store/express";
import { usePlatformSettings } from "@/store/platformSettings";
import { useShopProfiles, type ShopProfileEntry } from "@/store/shopProfiles";

/** Their work draws this many tiles, then this many more each time the list nears its end. */
export /**
 * A photo that would not load may carry an expired link (they live five
 * minutes): read the profile again. The store only re-reads when the links
 * really are stale, so a photo that is simply broken does not loop.
 */
function refreshProfile(profile: ShopProfile) {
  void useShopProfiles.getState().load(profile.supplierId);
}

const WORK_PAGE = 24;
export const WORK_NOTE = "Photos the shop already uploaded to its products. Tap a photo to see it full size.";
export const NO_PHOTOS = "No photos yet";
export const NO_REVIEWS = "No reviews yet";

/**
 * The shop profile on the map (gridgo-client#560), behind GRIDGO's
 * `shopProfile` switch. With the switch off, on an older API, or for a shop
 * GRIDGO will not show (404 or 403), nothing changes and nothing is asked:
 * the map's cards are as they were.
 *
 * One read per shop when its card opens (the sheet's photos and review come
 * from it); the tabs read nothing more, and photos load only when the sheet or
 * their tab draws them, small first. A closed shop's pin opens the profile
 * straight on Their work.
 */
export function useShopProfileOnMap(supplierId: string | null, kind: ShopProfileKind) {
  const on = usePlatformSettings((state) => shopProfileOn(state.settings));
  const closed = kind === "closed";
  const id = on && kind != null ? supplierId : null;
  const entry = useShopProfiles((state) => (id ? (state.entries[id] ?? null) : null));
  const [view, setView] = useState<{ id: string | null; tab: ProfileTab | null }>({ id: null, tab: null });
  if (view.id !== id) setView({ id, tab: id && closed ? "work" : null });

  useEffect(() => {
    if (id) void useShopProfiles.getState().load(id);
  }, [id]);
  // Nothing outlives the visit to the map.
  useEffect(() => () => useShopProfiles.getState().reset(), []);

  const missing = entry?.status === "missing";
  return {
    /** The read for the selected shop; null when there is none to show. */
    entry: id && !missing ? entry : null,
    /** The open tab while the profile is up; null shows the map's own card. */
    tab: id && !missing ? view.tab : null,
    open: (tab: ProfileTab) => {
      if (id) setView({ id, tab });
    },
    retry: () => {
      if (id) void useShopProfiles.getState().load(id, { retry: true });
    },
  };
}

/**
 * Which map cards have a profile: a closed pin opens it straight away; an open
 * shop's own card carries its preview. Ask price and home printer cards stay
 * as they are. Taken as a plain value so the map's render stays compiled.
 */
export type ShopProfileKind = "open" | "closed" | null;

export function shopProfileKind(card: ExpressShop | null): ShopProfileKind {
  if (!card || isAskPrice(card)) return null;
  if (isClosedUnavailable(card)) return "closed";
  return !isExpressUnavailable(card) && !isHomePrinter(card) ? "open" : null;
}

/** "“Sharp lines, true to scale.” · Carlo" */
function ReviewStrip({ review }: { review: ProfileReview }) {
  return (
    <View className="rounded-card border border-outline px-4 py-3" accessible>
      <Text className="text-body-lg text-text-secondary" numberOfLines={2}>
        <Text className="font-bold text-text-primary">{review.comment ? quoted(review.comment) : review.orderedItem ?? ""}</Text>
        {` · ${reviewerFirstName(review.reviewer)}`}
      </Text>
    </View>
  );
}

/**
 * Inside today's open shop card: three of the shop's own photos, one review
 * and See shop (Image 1, screen 1). Nothing while the read is out or failed:
 * the card works as it always has.
 */
export function ShopSheetPreview({ entry, onOpen }: { entry: ShopProfileEntry | null; onOpen: (tab: ProfileTab) => void }) {
  if (!entry || entry.status === "error" || entry.status === "missing") return null;
  const profile = entry.profile;
  if (!profile) {
    return (
      <View className="gap-2" accessibilityRole="progressbar" accessibilityLabel="Loading the shop's photos">
        <View className="flex-row gap-2">
          {[0, 1, 2].map((key) => (
            <View key={key} className="flex-1">
              <SkeletonLine width="w-full" height="h-24" />
            </View>
          ))}
        </View>
        <SkeletonLine width="w-full" height="h-11" />
      </View>
    );
  }
  const review = profile.reviews.featured;
  return (
    <View className="gap-2" testID="shop-sheet-preview">
      {profile.work.samplePhotos.length ? <PhotoRows photos={profile.work.samplePhotos} onPress={() => onOpen("work")} onStale={() => refreshProfile(profile)} /> : null}
      <View className="min-h-11 flex-row items-center gap-3 rounded-card border border-outline py-1 pl-4 pr-1">
        <Text className="min-w-0 flex-1 text-body text-text-secondary" numberOfLines={1}>
          {review ? (
            <>
              <Text className="font-bold text-text-primary">{review.comment ? quoted(review.comment) : review.orderedItem ?? ""}</Text>
              {` · ${reviewerFirstName(review.reviewer)}`}
            </>
          ) : (
            NO_REVIEWS
          )}
        </Text>
        <Pressable
          onPress={() => onOpen("services")}
          accessibilityRole="button"
          accessibilityLabel={`See shop, ${profile.name}`}
          className="gg-touch items-center justify-center px-3"
        >
          <Text className="text-body font-bold text-brand">See shop</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** "Your job  Documents A4 · 3 pages · ₱14 est.": the top of the profile's bottom bar. */
function ProfileJobLine({ card }: { card: ExpressShop }) {
  const prints = useExpress((state) => state.prints);
  const job = profileJobWords(prints, card.price?.printedPages ?? null, cardTotal(card));
  return (
    <View className="flex-row items-baseline justify-between gap-3" accessible accessibilityLabel={`Your job: ${job.job}${job.estimate ? `, ${job.estimate}` : ""}`}>
      <Text className="text-body text-text-muted">Your job</Text>
      <Text className="min-w-0 shrink text-right text-body text-text-primary" numberOfLines={1}>
        {job.job}
        {job.estimate ? (
          <>
            {" · "}
            <Text className="font-bold">{job.estimate}</Text>
          </>
        ) : null}
      </Text>
    </View>
  );
}

/** The profile's yellow button for a shop that can take the job: Ask this shop. */
export function OpenShopAction({
  card,
  fulfilment,
  sending,
  held,
  onSend,
  minimum,
}: {
  card: ExpressShop;
  fulfilment: ExpressFulfilment;
  sending?: boolean;
  held?: boolean;
  onSend: () => void;
  minimum?: DeliveryMinimumWays | null;
}) {
  if (minimum && fulfilment === "delivery" && isUnderDeliveryMinimum(card)) {
    return (
      <View className="gap-3">
        <ProfileJobLine card={card} />
        <DeliveryMinimumNotice {...minimum} line={MINIMUM_WAYS_LINE} />
      </View>
    );
  }
  const ready = isOpenPrinter(card) && !isPricePending(card) && cardTotal(card) != null && !sending && !held;
  return (
    <View className="gap-3">
      <ProfileJobLine card={card} />
      <Pressable
        onPress={onSend}
        disabled={!ready}
        accessibilityRole="button"
        accessibilityLabel="Ask this shop. Send your request"
        accessibilityHint={held && !sending ? SEND_WAITS_FOR_SEARCH : isPricePending(card) && !sending ? SEND_WAITS_FOR_PRICE : undefined}
        accessibilityState={{ disabled: !ready, busy: !!sending }}
        className={`min-h-14 items-center justify-center rounded-field bg-action-yellow px-4 py-2${ready ? "" : " gg-disabled"}`}
      >
        <Text className="text-button text-action-yellow-on">{sending ? "Sending…" : "Ask this shop"}</Text>
        <Text className="text-caption text-action-yellow-on">Send your request</Text>
      </Pressable>
    </View>
  );
}

/**
 * A closed shop's bottom bar: the map card's own Knock (gridgo-api#583), the
 * same state and component, so knocking from the profile is knocking from the
 * card. A shop that cannot be knocked shows what its card shows: a refusal
 * line if GRIDGO just refused, then Order the regular way (or its wait). With
 * GRIDGO's delivery paused on Deliver, the card's pause line comes first.
 * Never words that it cannot take Express (CEO decision 4): the hours row
 * says why it is closed.
 */
export function ClosedShopAction({
  card,
  pause = null,
  printersRead,
  onRegular,
  onTryAnother,
  regularWait,
}: {
  card: ExpressShop;
  /** GRIDGO's delivery not running, on Deliver (C12): the card's own reason line. */
  pause?: DeliveryPause | null;
  /** The printer read this card came from: a refusal hides Knock on it only. */
  printersRead: unknown;
  onRegular: () => void;
  onTryAnother: () => void;
  regularWait?: RegularWaitProps | null;
}) {
  const colors = useThemeColors();
  const knock = useKnockView(card, printersRead);
  const regular = regularWait?.blocked ? (
    <RegularWait {...regularWait} />
  ) : (
    <SecondaryButton label="Order the regular way" onPress={onRegular} />
  );
  const paused = deliveryOff(card, pause) ? `${deliveryPauseLine(pause)} ${SWITCH_TO_PICKUP_LINE}` : null;
  return (
    <View className="gap-3">
      {/* A waiting knock's box already names the job; on a small phone the line is room the shop's work needs. */}
      {knock?.kind === "waiting" ? null : <ProfileJobLine card={card} />}
      {paused ? (
        <View className="flex-row items-center gap-2 rounded-field bg-surface-variant px-3 py-2.5" accessible accessibilityLabel={paused} testID="shop-profile-pause">
          <Truck size={16} color={colors.textSecondary} strokeWidth={2.25} aria-hidden />
          <Text className="min-w-0 flex-1 text-body text-text-primary">{paused}</Text>
        </View>
      ) : null}
      {knock ? (
        <KnockBlock card={card} view={knock} regular={regular} onTryAnother={onTryAnother} printersRead={printersRead} />
      ) : (
        <>
          <KnockRefusal supplierId={card.supplierId} printersRead={printersRead} />
          {regular}
        </>
      )}
    </View>
  );
}

function Tabs({ tab, onTab }: { tab: ProfileTab; onTab: (tab: ProfileTab) => void }) {
  const dark = useThemeName() === "dark";
  const tabs: { key: ProfileTab; label: string }[] = [
    { key: "services", label: "Services" },
    { key: "work", label: "Their work" },
    { key: "reviews", label: "Reviews" },
  ];
  return (
    <View className="flex-row rounded-card border border-outline bg-surface-variant p-1" accessibilityRole="tablist">
      {tabs.map(({ key, label }) => {
        const on = key === tab;
        return (
          <Pressable
            key={key}
            onPress={() => onTab(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            className={`min-h-11 flex-1 items-center justify-center rounded-field ${on ? (dark ? "bg-accent" : "bg-surface") : ""}`}
          >
            <Text className={on ? (dark ? "text-body-lg font-bold text-accent-on" : "text-body-lg font-bold text-text-primary") : "text-body-lg font-medium text-text-secondary"}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function InfoChip({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <View className="flex-row items-center gap-1.5 rounded-pill border border-outline px-3 py-2" accessible accessibilityLabel={label}>
      {icon}
      <Text className="text-body text-text-primary">{label}</Text>
    </View>
  );
}

function ServicesTab({ profile }: { profile: ShopProfile }) {
  const colors = useThemeColors();
  const hours = hoursChipWords(profile.hours);
  const how = fulfilmentWords(profile.fulfillment);
  const files = acceptedWords(profile.accepted);
  const icon = (Icon: typeof Calendar) => <Icon size={15} color={colors.textSecondary} strokeWidth={2.25} aria-hidden />;
  return (
    <View className="gap-3" testID="shop-profile-services">
      <View className="flex-row flex-wrap gap-2">
        {hours ? <InfoChip icon={icon(Calendar)} label={hours} /> : null}
        {how ? <InfoChip icon={icon(Truck)} label={how} /> : null}
        {files ? <InfoChip icon={icon(File)} label={files} /> : null}
      </View>
      <View className="gap-2">
        {profile.services.map((service) => {
          const from = serviceFromWords(service);
          return (
            <View
              key={service.serviceKey}
              className={`flex-row items-center gap-3 rounded-card bg-surface px-3 py-3 ${service.express ? "border-2 border-action-yellow" : "border border-outline"}`}
              accessible
              accessibilityLabel={[service.name, service.express ? "Express" : null, from?.price, from?.unit].filter(Boolean).join(", ")}
            >
              <View className="h-10 w-10 items-center justify-center rounded-field bg-surface-variant">
                <ServiceSymbol symbol={service.symbol} />
              </View>
              <View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-x-2 gap-y-1">
                <Text className="text-body-lg font-bold text-text-primary">{service.name}</Text>
                {service.express ? (
                  <View className="rounded-sm bg-action-yellow px-1.5 py-0.5">
                    <Text className="text-caption font-bold text-action-yellow-on">EXPRESS</Text>
                  </View>
                ) : null}
              </View>
              {from ? (
                <View className="items-end">
                  <Text className="text-body-lg font-bold text-text-primary">{from.price}</Text>
                  {from.unit ? <Text className="text-caption text-text-muted">{from.unit}</Text> : null}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

function WorkTab({
  profile,
  closed,
  chip,
  onChip,
  limit,
}: {
  profile: ShopProfile;
  closed: boolean;
  chip: string;
  onChip: (chip: string) => void;
  limit: number;
}) {
  const colors = useThemeColors();
  const [viewing, setViewing] = useState<number | null>(null);
  const photos = photosFor(profile.work.photos, chip);
  const shown = photos.slice(0, limit);
  const featured = profile.reviews.featured;
  if (!profile.work.photos.length) {
    return (
      <View className="items-center gap-2 py-8" testID="shop-profile-work">
        <Images size={28} color={colors.textMuted} strokeWidth={2} aria-hidden />
        <Text className="text-body-lg text-text-secondary">{NO_PHOTOS}</Text>
      </View>
    );
  }
  // The full-size viewer reads the 1200 px copy, only for the photo tapped and the ones swiped to.
  const viewable = photos.flatMap((photo) => {
    const big = photoVariant(photo, "medium");
    const small = photoVariant(photo, "thumb");
    const view: ViewerPhoto | null = big.url
      ? { uri: big.url, fileId: big.cacheKey, alt: photoCaption(photo), thumbUri: small.url, thumbCacheKey: small.cacheKey }
      : null;
    return view ? [{ fileId: photo.fileId, view }] : [];
  });
  return (
    <View className="gap-3" testID="shop-profile-work">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {[{ key: "all", label: "All" }, ...profile.work.chips].map(({ key, label }) => {
          const on = key === chip;
          return (
            <Pressable
              key={key}
              onPress={() => onChip(key)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              className={`min-h-11 justify-center rounded-pill px-4 ${on ? "bg-action-yellow" : "border border-outline bg-surface"}`}
            >
              <Text className={on ? "text-body font-bold text-action-yellow-on" : "text-body font-medium text-text-primary"}>{label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <PhotoRows
        photos={shown}
        onPress={(photo) => {
          const at = viewable.findIndex((row) => row.fileId === photo.fileId);
          if (at >= 0) setViewing(at);
        }}
        onStale={() => refreshProfile(profile)}
      />
      {closed && featured ? <ReviewStrip review={featured} /> : <Text className="text-body text-text-muted">{WORK_NOTE}</Text>}
      <SamplePhotoViewer photos={viewable.map((row) => row.view)} index={viewing ?? 0} open={viewing != null} onClose={() => setViewing(null)} />
    </View>
  );
}

function ReviewsTab({ profile, now }: { profile: ShopProfile; now: number }) {
  const colors = useThemeColors();
  const { summary, items } = profile.reviews;
  if (!items.length) {
    return (
      <View className="items-center gap-2 py-8" testID="shop-profile-reviews">
        <MessageSquareText size={28} color={colors.textMuted} strokeWidth={2} aria-hidden />
        <Text className="text-body-lg text-text-secondary">{NO_REVIEWS}</Text>
      </View>
    );
  }
  return (
    <View className="gap-2" testID="shop-profile-reviews">
      {summary ? (
        <View className="flex-row items-center gap-4 rounded-card border border-outline px-4 py-3" testID="shop-profile-review-summary">
          <View className="items-center" accessible accessibilityLabel={`${summary.average.toFixed(1)} out of 5, ${reviewCountWords(summary.count)}`}>
            <Text className="font-bold text-text-primary" style={{ fontSize: 40, lineHeight: 46 }}>
              {summary.average.toFixed(1)}
            </Text>
            <Text className="text-body text-text-secondary">{reviewCountWords(summary.count)}</Text>
          </View>
          <View className="min-w-0 flex-1 gap-1.5">
            {summary.starBars.map((bar) => (
              <View key={bar.stars} className="flex-row items-center gap-2" accessible accessibilityLabel={`${bar.stars} stars, ${bar.count}`}>
                <Text className="w-3 text-caption text-text-secondary">{bar.stars}</Text>
                <View className="h-2 min-w-0 flex-1 overflow-hidden rounded-pill bg-outline">
                  <View
                    className="h-2 rounded-pill bg-action-yellow"
                    style={{ width: `${summary.count ? Math.max(bar.count ? 2 : 0, (bar.count / summary.count) * 100) : 0}%` }}
                  />
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      {items.map((review) => {
        const age = reviewAge(review.createdAt, now);
        return (
          <View key={review.id} className="gap-1 rounded-card border border-outline px-4 py-3" accessible testID="shop-profile-review">
            <View className="flex-row items-center justify-between gap-3">
              <Text className="min-w-0 flex-1 text-body-lg font-bold text-text-primary" numberOfLines={1}>
                {review.reviewer}
              </Text>
              {age ? <Text className="text-body text-text-muted">{age}</Text> : null}
            </View>
            {review.qualityStars != null ? <ReviewStars value={review.qualityStars} /> : null}
            {review.comment ? <Text className="text-body-lg text-text-primary">{review.comment}</Text> : null}
            {review.orderedItem ? <Text className="text-body text-text-muted">{review.orderedItem}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

/**
 * The profile, in the same panel over the map: header, a closed shop's hours
 * row, Services · Their work · Reviews, and the bottom bar with the client's
 * job and the one way on. ✕ goes back to the map; nothing is sent before the
 * bottom button.
 */
export function ShopProfilePanel({
  card,
  entry,
  tab,
  onTab,
  onRetry,
  onClose,
  action,
  onLayout,
  height,
}: {
  card: Pick<ExpressShop, "name" | "printerType" | "unavailableReason" | "isOpenNow" | "openStatus" | "logo"> &
    Partial<Pick<ExpressShop, "rating">> & { distanceMeters: number | null };
  entry: ShopProfileEntry | null;
  tab: ProfileTab;
  onTab: (tab: ProfileTab) => void;
  onRetry: () => void;
  onClose: () => void;
  /** Ask this shop, or the closed shop's way on. */
  action: ReactNode;
  onLayout?: (height: number) => void;
  /** The map's height: the profile covers it. */
  height?: number;
}) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const profile = entry?.profile ?? null;
  const home = isHomePrinter(card);
  const name = profile?.name ?? (home ? "Home printer" : card.name);
  const closed = profileClosed(profile?.hours ?? null, isClosedUnavailable(card));
  const rating = profile ? headerRating(profile) : card.rating ? `${card.rating.average.toFixed(1)} (${card.rating.count})` : null;
  const distance = card.distanceMeters == null ? null : home ? homeDistanceWords(card.distanceMeters) : distanceLabel(card.distanceMeters);
  const openTill = closed ? null : openTillWords(profile?.hours ?? null);
  const weekly = weeklyHoursLine(profile?.hours ?? null);
  // "☆ 4.9 (21) · 8.2 km · Open till 8 PM": stars only from GRIDGO's minimum up.
  const meta: ReactNode[] = [];
  if (rating) {
    meta.push(
      <View className="flex-row items-center gap-1" accessible accessibilityLabel={rating.replace(/ \((\d+)\)/, " stars, $1 reviews")}>
        <Star size={14} color={colors.ratingInk} strokeWidth={2.25} aria-hidden />
        <Text className="text-body text-text-secondary">{rating}</Text>
      </View>,
    );
  }
  if (distance) meta.push(<Text className="text-body text-text-secondary">{distance}</Text>);
  if (openTill) meta.push(<Text className="text-body text-success">{openTill}</Text>);
  // Their work's chip and how many tiles are drawn; the photos page in as the list nears its end.
  const [chip, setChip] = useState("all");
  const [limit, setLimit] = useState(WORK_PAGE);
  const [now] = useState(() => Date.now());
  const nearEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    if (tab === "work" && contentOffset.y + layoutMeasurement.height >= contentSize.height - 240) {
      setLimit((value) => value + WORK_PAGE);
    }
  };

  return (
    <View
      onLayout={(event) => onLayout?.(event.nativeEvent.layout.height)}
      className="rounded-t-card border-t border-outline bg-surface"
      style={{ height }}
      accessibilityLabel={`${name}, shop profile`}
      testID="shop-profile"
    >
      <View className="items-center pb-1 pt-2">
        <View className="h-1 w-10 rounded-pill bg-outline" />
      </View>
      <View className="px-4 pt-1">
        <View className="flex-row items-center gap-3">
          <ProfileAvatar name={name} initials={profile?.initials ?? name.slice(0, 2).toUpperCase()} home={home} logo={profile?.logo ?? card.logo ?? null} muted={closed} onStale={profile ? () => refreshProfile(profile) : undefined} />
          <View className="min-w-0 flex-1">
            <View className="flex-row items-center gap-1.5">
              <Text className="min-w-0 shrink text-h3 text-text-primary" numberOfLines={1} accessibilityRole="header">
                {name}
              </Text>
              {profile?.verified ? <VerifiedMark /> : null}
            </View>
            <View className="flex-row flex-wrap items-center gap-x-1">
              {meta.map((part, index) => (
                // The dot rides after its part, so a wrapped line never starts with one.
                <View key={index} className="flex-row items-center gap-x-1">
                  {part}
                  {index < meta.length - 1 ? <Text className="text-body text-text-secondary">·</Text> : null}
                </View>
              ))}
            </View>
          </View>
          <RoundClose onPress={onClose} />
        </View>
      </View>
      {/* Only the name row and the bar are fixed: the hours row scrolls away and the tabs stick,
          so a small phone with Knock in the bar still has room for the shop's work. */}
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 16 }}
        stickyHeaderIndices={[closed ? 1 : 0]}
        onScroll={nearEnd}
        scrollEventThrottle={100}
        bounces={false}
      >
        {closed ? (
          <View className="px-4 pt-3">
            <View className="flex-row items-center gap-3 rounded-card border border-outline px-4 py-3" accessible testID="shop-profile-hours">
              <Clock size={20} color={colors.ratingInk} strokeWidth={2.25} aria-hidden />
              <View className="min-w-0 flex-1">
                <Text className="text-body-lg font-bold text-text-primary">{closedRowTitle(profile?.hours ?? null)}</Text>
                {weekly ? <Text className="text-body text-text-secondary">{weekly}</Text> : null}
              </View>
            </View>
          </View>
        ) : null}
        <View className="bg-surface px-4 pb-3 pt-3">
          <Tabs tab={tab} onTab={onTab} />
        </View>
        <View className="px-4">
          {!profile && entry?.status === "error" ? (
            <View className="gap-3 py-2">
              <Text className="text-body text-text-secondary" accessibilityRole="alert">
                {entry.error}
              </Text>
              <SecondaryButton label="Try again" onPress={onRetry} />
            </View>
          ) : !profile ? (
            <View className="gap-3 py-2" accessibilityRole="progressbar" accessibilityLabel="Loading the shop">
              <SkeletonLine width="w-2/3" height="h-8" />
              <SkeletonLine width="w-full" height="h-16" />
              <SkeletonLine width="w-full" height="h-16" />
            </View>
          ) : tab === "services" ? (
            <ServicesTab profile={profile} />
          ) : tab === "work" ? (
            <WorkTab
              profile={profile}
              closed={closed}
              chip={chip}
              onChip={(next) => {
                setChip(next);
                setLimit(WORK_PAGE);
              }}
              limit={limit}
            />
          ) : (
            <ReviewsTab profile={profile} now={now} />
          )}
        </View>
      </ScrollView>
      <View className="gap-3 border-t border-outline px-4 pt-3" style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
        {action}
      </View>
    </View>
  );
}
