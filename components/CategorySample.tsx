import { ChevronRight } from "lucide-react-native";
import { Text, View, useWindowDimensions } from "react-native";
import { Pressable } from "@/components/Pressable";

import { GridgoPrice, gridgoPriceLabel } from "@/components/GridgoPrice";
import { SamplePhoto } from "@/components/SamplePhoto";
import { ShopHoursLine } from "@/components/ShopHoursLine";
import { useThemeColors } from "@/hooks/useTheme";
import { spacing, typography } from "@/constants/theme";
import type { CatalogItem, CatalogPhoto } from "@/lib/api";
import { listingSummaryLine, minimumTag, printTimeLine, samplePhotoCacheKey, samplePhotoUri, unitLine } from "@/lib/listing";
import type { ProductSubcategory } from "@/lib/productCategories";
import { shopHoursSpoken, type ShopHoursView } from "@/lib/shopHours";
import { useServiceFeeRateBps } from "@/store/platformSettings";

type Props = {
  subcategory: ProductSubcategory;
  listing: CatalogItem | null;
  onPress: () => void;
  /** The screen's re-read for an expired photo link (`SamplePhoto.onStale`). */
  onStalePhoto?: () => Promise<unknown> | void;
  /**
   * Every shop printing this is closed: until when, or for now
   * (`subcategoryHoursView`). Absent while any of them is open.
   */
  hours?: ShopHoursView | null;
};

/**
 * What the sample tile reads, and nothing more. A shop listing fits it, and so
 * does a curated Home card (`FeaturedPrint`), which carries GRIDGO's price but
 * no shop figure and no alt text.
 */
export type SampleListing = Pick<CatalogItem, "pricingUnit" | "packageQty" | "measureUnit"> & {
  fromPriceMinor?: number | null;
  clientFromPriceMinor?: number | null;
  unitName?: string | null;
  minimumOrderPieces?: number | null;
  photos: readonly Partial<CatalogPhoto>[];
};

type CardProps = Omit<Props, "subcategory" | "listing"> & {
  /** What the tile is called, and the contents line under it. */
  subcategory: Pick<ProductSubcategory, "name"> & Partial<ProductSubcategory>;
  listing: SampleListing | null;
  /** Square on the wall, where the card is the page. Wide in a strip. */
  photoRatio?: "square" | "wide";
  /**
   * The contents line. On the category wall it is what separates two
   * neighbouring families; in Home's strip the board underneath already lists
   * them, so the card is a photograph and a price and nothing else.
   */
  showExamples?: boolean;
};

/**
 * The peso line: GRIDGO's price for the cheapest way this sells, and its unit.
 * `spoken` is the same figure for the row's label; the drawn one goes through
 * `GridgoPrice`, which draws the API's client figure — and on an older payload
 * waits for the rate rather than showing the shop's own.
 */
function moneyLine(
  listing: SampleListing | null,
  rate: number | null,
): {
  clientMinor: number | null;
  supplierMinor: number | null;
  spoken: string;
  unit: string;
  minTag: string | null;
} | null {
  if (!listing) return null;
  return {
    clientMinor: listing.clientFromPriceMinor ?? null,
    supplierMinor: listing.fromPriceMinor ?? null,
    spoken: `from ${gridgoPriceLabel(listing.fromPriceMinor, rate, listing.clientFromPriceMinor)}`,
    unit: unitLine(listing),
    minTag: minimumTag(listing),
  };
}

function sampleLabel(
  name: string,
  money: ReturnType<typeof moneyLine>,
  hours: ShopHoursView | null | undefined,
): string {
  return [
    name,
    money ? `${money.spoken} ${money.unit}` : null,
    money?.minTag,
    hours ? shopHoursSpoken(hours) : null,
  ]
    .filter(Boolean)
    .join(", ");
}

function sampleUrl(listing: SampleListing | null): string | null {
  return listing ? samplePhotoUri(listing.photos[0], "thumb") : null;
}

function sampleCacheKey(listing: SampleListing | null): string | null {
  return listing ? samplePhotoCacheKey(listing.photos[0], "thumb") : null;
}

function sampleOriginalUrl(listing: SampleListing | null): string | null {
  return listing ? samplePhotoUri(listing.photos[0]) : null;
}

/**
 * One thing GRIDGO can print, as a quote strip.
 *
 * Sample on the left; beside it what it is, then the peso amount and how it is
 * sold on a row of their own — the same strip a shop scans on its own board, minus the
 * press's name. A client picking flyers is choosing the work, not the shop.
 */
export function CategorySampleRow({
  subcategory, listing, onPress, onStalePhoto, hours, showExamples = true,
}: Props & { showExamples?: boolean }) {
  const colors = useThemeColors();
  const rate = useServiceFeeRateBps();
  const money = moneyLine(listing, rate);
  const summaryLine = listingSummaryLine(listing) ?? printTimeLine(listing);

  return (
    <View className="flex-row items-center gap-3 rounded-card border border-outline-subtle bg-surface pl-3">
      <View className="w-20 shrink-0 py-3">
        <SamplePhoto
          url={sampleUrl(listing)}
          expiresAt={listing?.photos[0]?.downloadUrlExpiresAt}
          fileId={sampleCacheKey(listing)}
          viewerUrl={sampleOriginalUrl(listing)}
          viewerFileId={listing?.photos[0]?.fileId}
          onStale={onStalePhoto}
          altText={listing?.photos[0]?.altText ?? subcategory.name}
          emptyLabel="No sample"
          frame="plain"
        />
      </View>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={[sampleLabel(subcategory.name, money, null), summaryLine, hours && shopHoursSpoken(hours)].filter(Boolean).join(", ")}
        accessibilityHint="Choose this product to start a print job"
        className="gg-touch min-w-0 flex-1 flex-row items-center gap-1 self-stretch py-3 pr-2"
        style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
      >
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-body-lg font-bold text-text-primary">{subcategory.name}</Text>
          {money ? (
            <View className="flex-row flex-wrap items-baseline gap-x-1.5">
              <GridgoPrice
                clientMinor={money.clientMinor}
                supplierMinor={money.supplierMinor}
                prefix="From "
                className="text-body font-medium text-text-primary"
                waitingWidth="w-20"
              />
              <Text className="text-caption text-text-secondary">{money.unit}</Text>
            </View>
          ) : null}
          {showExamples && subcategory.examples ? (
            <Text className="text-caption text-text-secondary">{subcategory.examples}</Text>
          ) : null}
          {summaryLine ? <Text className="text-caption text-text-secondary">{summaryLine}</Text> : null}
          <ShopHoursLine view={hours ?? null} />
        </View>
        <ChevronRight size={16} strokeWidth={2} color={colors.textSecondary} aria-hidden />
      </Pressable>
    </View>
  );
}

/**
 * Two lines of room for the name, whether or not the name needs them.
 *
 * These cards stand side by side — in a row on the wall, in a strip on Home —
 * and the only part of them that changes height is the name. Left to size
 * itself, "Flyers" made a card one line shorter than "Corporate giveaways"
 * beside it, so the two prices sat at different heights and the bottom edges
 * were ragged.
 *
 * Android ignores `minHeight` on `Text` (it sizes to the glyphs, then the
 * next line stacks against that). A wrapping name also grows past the token
 * line-height because Android adds font padding. So the reservations are
 * `View`s with a fixed `height`, and the text inside has font padding off.
 *
 * The block under the photo is reserved as well as the name, because a
 * subcategory without an example line, or a listing with no price, would drop
 * a line and start the ragged edge again.
 *
 * **The reservation is in the phone's text size, not in the design's.** React
 * Native multiplies both `fontSize` and `lineHeight` by the OS font scale, and
 * these boxes were raw numbers that did not move with it — so a client who had
 * turned text up got "per pack of 100" sliced through the middle and the second
 * line of a wrapped name shaved off, while the same card is perfect at 1x. The
 * clip is a guard against a tight line-box painting into the photo above, and
 * it must never be what decides how much of a sentence a person reads.
 */
const NAME_LINES = 2;
const EXAMPLE_LINES = 2;

/**
 * The card's reserved slots at this phone's text size.
 *
 * Never scales below 1: a client who has turned text *down* gets the design's
 * rhythm rather than a card squeezed tighter than it was drawn.
 */
export function sampleCardSlots(fontScale: number, withExamples: boolean) {
  const scale = Number.isFinite(fontScale) ? Math.max(1, fontScale) : 1;
  const name = typography.body.lineHeight * NAME_LINES * scale;
  const examples = withExamples ? typography.caption.lineHeight * EXAMPLE_LINES * scale : 0;
  const price = (typography.body.lineHeight + typography.caption.lineHeight) * scale;
  const gaps = spacing.xs * (withExamples ? 2 : 1);
  return { name, examples, price, copy: name + examples + price + gaps };
}

const textSlot = {
  includeFontPadding: false,
  fontSize: typography.body.fontSize,
  lineHeight: typography.body.lineHeight,
} as const;

const captionSlot = {
  includeFontPadding: false,
  fontSize: typography.caption.fontSize,
  lineHeight: typography.caption.lineHeight,
} as const;

/**
 * One thing GRIDGO can print, as a sample tile.
 *
 * The photo leads because that is what a client picks with. Under it, the name
 * and the starting price — the two facts that decide a tap.
 */
export function CategorySampleCard({
  subcategory,
  listing,
  onPress,
  onStalePhoto,
  photoRatio = "square",
  showExamples = true,
  hours,
}: CardProps) {
  const { fontScale } = useWindowDimensions();
  const slots = sampleCardSlots(fontScale, showExamples);
  const rate = useServiceFeeRateBps();
  const money = moneyLine(listing, rate);

  return (
    <View className="overflow-hidden rounded-card border border-outline bg-surface">
      <SamplePhoto
        url={sampleUrl(listing)}
        expiresAt={listing?.photos[0]?.downloadUrlExpiresAt}
        fileId={sampleCacheKey(listing)}
        viewerUrl={sampleOriginalUrl(listing)}
        viewerFileId={listing?.photos[0]?.fileId}
        onStale={onStalePhoto}
        altText={listing?.photos[0]?.altText ?? subcategory.name}
        emptyLabel="No sample"
        ratio={photoRatio}
      />
      {/* On the photo, so every card on the wall keeps the same height
          whether or not its shops are open. Announced with the card. */}
      {hours ? (
        <View pointerEvents="none" className="absolute left-2 top-2 right-2" aria-hidden>
          <ShopHoursLine view={hours} pill />
        </View>
      ) : null}
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={sampleLabel(subcategory.name, money, hours)}
        accessibilityHint="Finds GRIDGO's printer for this"
        style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
      >
        <View className="px-3 pb-3">
          <View
            testID="sample-card-copy"
            style={{ height: slots.copy, gap: spacing.xs, overflow: "hidden" }}
          >
            <View
              testID="sample-card-name"
              style={{ height: slots.name, overflow: "hidden" }}
            >
              <Text
                className="font-medium text-text-primary"
                numberOfLines={NAME_LINES}
                style={textSlot}
              >
                {subcategory.name}
              </Text>
            </View>
            {showExamples ? (
              <View style={{ height: slots.examples, overflow: "hidden" }}>
                {subcategory.examples ? (
                  <Text
                    className="text-text-muted"
                    numberOfLines={EXAMPLE_LINES}
                    style={captionSlot}
                  >
                    {subcategory.examples}
                  </Text>
                ) : null}
              </View>
            ) : null}
            <View style={{ height: slots.price, overflow: "hidden" }}>
              {money ? (
                <>
                  <GridgoPrice
                    clientMinor={money.clientMinor}
                    supplierMinor={money.supplierMinor}
                    prefix="From "
                    className="text-text-primary"
                    style={textSlot}
                    numberOfLines={1}
                    waitingWidth="w-20"
                  />
                  <Text className="text-text-muted" numberOfLines={1} style={captionSlot}>
                    {money.minTag ? `${money.unit} · ${money.minTag}` : money.unit}
                  </Text>
                </>
              ) : null}
            </View>
          </View>
        </View>
      </Pressable>
    </View>
  );
}
