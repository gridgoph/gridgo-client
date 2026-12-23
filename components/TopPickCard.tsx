import { ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";

import { GridgoPrice, gridgoPriceLabel } from "@/components/GridgoPrice";
import { PrintSticker } from "@/components/PrintSticker";
import { SamplePhoto } from "@/components/SamplePhoto";
import { SamplePhotoViewer } from "@/components/SamplePhotoViewer";
import { StatusChip } from "@/components/StatusChip";
import { ShopHoursLine } from "@/components/ShopHoursLine";
import { ZoneRatingLine } from "@/components/ZoneRatingLine";
import { useThemeColors } from "@/hooks/useTheme";
import type { MatchListing, MatchResult } from "@/lib/api";
import { nearReadyLine } from "@/lib/deadlineCalendar";
import { ratingLabel, zoneLine } from "@/lib/distanceZone";
import { startsFromBase } from "@/lib/gridgoPrice";
import { minimumTag, samplePhotoCacheKey, samplePhotoUri, unitLine } from "@/lib/listing";
import { matchBadge, placeLabel, readyInLine } from "@/lib/match";
import { printerCapLine } from "@/lib/printerWidth";
import { readyByDate } from "@/lib/readyTime";
import { reviewStartsLine } from "@/lib/operatingHours";
import { rushPriceLine, schedulingChip } from "@/lib/scheduling";
import { shopHoursSpoken, shopHoursView } from "@/lib/shopHours";
import { useServiceFeeRateBps } from "@/store/platformSettings";

type Props = {
  match: MatchResult;
  /** The Top Pick listing — `match.listings[0]`. */
  listing: MatchListing;
  onPress: () => void;
  /** The screen's re-read for an expired photo link (`SamplePhoto.onStale`). */
  onStalePhoto?: () => Promise<unknown> | void;
};

/**
 * Only use the client-facing listing, queue and promise. The compatibility
 * shop block can carry private printer details and must stay off the card.
 */
export function TopPickCard({ match, listing, onPress, onStalePhoto }: Props) {
  const colors = useThemeColors();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 350 || fontScale > 1.3;
  const rate = useServiceFeeRateBps();
  const badge = matchBadge(match);
  const photo = listing.photos[0];
  const original = samplePhotoUri(photo) ?? samplePhotoUri(photo, "thumb");
  const alt = photo?.altText ?? `Sample ${listing.name} printed through GRIDGO`;
  const [viewing, setViewing] = useState(false);
  const from = startsFromBase(listing) ? "From " : "";
  const placeInLine =
    listing.placeInLine ?? (match.queue ? match.queue.jobsAhead + 1 : null);
  const place = placeLabel(placeInLine);
  const scheduling = listing.scheduling ?? match.scheduling ?? null;
  const promise = listing.readyBy ?? match.promiseBy ?? scheduling?.readyBy ?? null;
  const readyBy = readyByDate(promise);
  // Same-day work says its clock time in words, the way the calendar did.
  const readyIn = nearReadyLine(promise) ?? readyInLine(promise);
  const chip = schedulingChip(scheduling);
  // Only the price GRIDGO sent for the faster speed; never worked out here.
  const rushPrice = scheduling?.status === "rush" ? rushPriceLine(scheduling.rushTier, unitLine(listing)) : null;
  // Out of hours the date already waits for GRIDGO's review; say from when.
  const reviewStarts = reviewStartsLine(listing.review ?? match.operatingStatus);
  const cap = printerCapLine(listing);
  const minTag = minimumTag(listing);
  const zone = match.distanceZone ?? listing.distanceZone;
  const rating = match.rating ?? listing.rating;
  // The listing's own copy of the shop's hours; the match's `shop` block is
  // never read here, even though it carries the same field.
  const hours = shopHoursView(listing.shopHours);

  const label = [
    `Top pick${badge ? `, ${match.matchReason?.label}` : ""}`,
    listing.name,
    `${from.toLowerCase()}${gridgoPriceLabel(listing.fromPriceMinor, rate, listing.clientFromPriceMinor)} ${unitLine(listing)}`,
    minTag,
    cap,
    hours ? shopHoursSpoken(hours) : null,
    place,
    readyBy ? `ready by ${readyBy}` : null,
    readyIn,
    chip?.label,
    rushPrice,
    reviewStarts,
    zoneLine(zone, listing.distanceKm),
    ratingLabel(rating),
  ]
    .filter(Boolean)
    .join(", ");

  // VoiceOver groups the contents of a button. Keep the photo available
  // as a second action even when the nested thumbnail isn't a focus stop.
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens print options"
      accessibilityActions={original ? [{ name: "preview", label: `Open ${alt} larger` }] : undefined}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === "preview" && original) setViewing(true);
      }}
      className="overflow-hidden rounded-card border-2 border-brand bg-surface active:opacity-80"
    >
      <View className="flex-row flex-wrap items-baseline gap-x-2 gap-y-1 px-4 pt-3">
        <Text className="text-h3 text-brand">TOP PICK</Text>
        {badge ? <Text className="max-w-full text-overline font-bold text-text-secondary">{badge}</Text> : null}
      </View>
      <View className={stacked
        ? "gap-3 p-4"
        : "flex-row items-center gap-3 p-4"}>
        {photo ? (
          <View className={stacked ? "w-36" : "w-24"}>
            <SamplePhoto
              url={samplePhotoUri(photo, "thumb")}
              expiresAt={photo.downloadUrlExpiresAt}
              fileId={samplePhotoCacheKey(photo, "thumb")}
              onOpen={() => setViewing(true)}
              onStale={onStalePhoto}
              altText={alt}
              ratio="square"
              contentFit="contain"
            />
          </View>
        ) : null}
        <View className={stacked ? "gap-1" : "min-w-0 flex-1 gap-1"}>
          <Text className="text-h3 text-text-primary">{listing.name}</Text>
          <GridgoPrice
            clientMinor={listing.clientFromPriceMinor}
            supplierMinor={listing.fromPriceMinor}
            prefix={from}
            suffix={` ${unitLine(listing)}`}
            className="text-body font-bold text-text-primary"
          />
          {minTag ? <Text className="text-caption text-text-secondary">{minTag}</Text> : null}
          {cap ? <Text className="text-caption text-text-secondary">{cap}</Text> : null}
          {hours ? <ShopHoursLine view={hours} /> : null}
          <ZoneRatingLine zone={zone} distanceKm={listing.distanceKm} rating={rating} />
        </View>
      </View>
      <View
        className="mx-4 mb-4 flex-row items-center gap-3 border-t border-outline pt-3"
      >
        <PrintSticker name="events" size={36} />
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-overline text-text-secondary">READY BY</Text>
          <Text className="text-body-lg font-bold text-text-primary">
            {readyBy ?? "GRIDGO confirms"}
          </Text>
          {place || readyIn ? (
            <View className="flex-row flex-wrap items-baseline gap-x-3 gap-y-1">
              {place ? <Text className="text-body text-text-secondary">{place}</Text> : null}
              {readyIn ? <Text className="text-body text-text-secondary">{readyIn}</Text> : null}
            </View>
          ) : null}
          {chip ? <StatusChip tone={chip.tone} label={chip.label} icon={chip.icon} /> : null}
          {rushPrice ? <Text className="text-body text-text-secondary">{rushPrice}</Text> : null}
          {reviewStarts ? <Text className="text-caption text-text-secondary">{reviewStarts}</Text> : null}
        </View>
        <ChevronRight size={20} color={colors.textSecondary} strokeWidth={2.5} aria-hidden />
      </View>
      {original && viewing ? (
        <SamplePhotoViewer
          photos={[{ uri: original, alt, fileId: photo.fileId }]}
          open
          onClose={() => setViewing(false)}
        />
      ) : null}
    </Pressable>
  );
}
