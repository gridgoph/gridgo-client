import { Maximize2, Zap } from "lucide-react-native";
import { useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";

import { sampleCardSlots, type SampleListing } from "@/components/CategorySample";
import { GridgoPrice, gridgoPriceLabel } from "@/components/GridgoPrice";
import { PlanSampleViewer } from "@/components/PlanSampleViewer";
import { Pressable } from "@/components/Pressable";
import { SamplePhoto } from "@/components/SamplePhoto";
import { ShopHoursLine } from "@/components/ShopHoursLine";
import { fileViewer, spacing, typography } from "@/constants/theme";
import { useThemeColors } from "@/hooks/useTheme";
import { samplePhotoCacheKey, samplePhotoUri, unitLine } from "@/lib/listing";
import { PLAN_READY_LINE, type PlanExpress } from "@/lib/planExpress";
import { shopHoursSpoken, type ShopHoursView } from "@/lib/shopHours";
import { useServiceFeeRateBps } from "@/store/platformSettings";

type Props = {
  name: string;
  plan: PlanExpress;
  listing: SampleListing | null;
  /** Every shop printing this is closed: "Ready in minutes" would not be true. */
  hours?: ShopHoursView | null;
  /** Express "Your files" with this plan type chosen. */
  onPress: () => void;
  onStalePhoto?: () => Promise<unknown> | void;
};

/** The expand arrow's visible disc; the tap area around it is 44 × 44. */
const EXPAND_DISC = 30;
const EXPAND_HIT = 44;
/** The disc's distance from the photo's bottom-right corner. */
const EXPAND_INSET = 4;
/** The list card's photo edge (R-2). */
const PHOTO_SIZE = 104;
/** The wall tile's border plus padding around its photo. */
const TILE_INSET = 10;

/**
 * Whiteprint and Digital Blueprint on Specialized & Prototyping (issue report
 * 35BF569B, gridgo-client#505): the Documents Express card's highlight, with
 * the sample kept — the picture is how a student tells whiteprint, blue ink
 * and blue paper apart — and an arrow on it that opens the sample full
 * screen. A tap anywhere else, or "Print this" in the viewer, opens Express.
 */
export function PlanExpressRow({ name, plan, listing, hours, onPress, onStalePhoto }: Props) {
  const colors = useThemeColors();
  const [viewing, setViewing] = useState(false);
  const { photo, thumbUrl, thumbCacheKey, fileId, unit, label } = usePlanCardFacts({ name, plan, listing, hours });
  const pad = spacing.md;
  const fullPhoto = photo ?? thumbUrl;

  return (
    <View testID={`plan-express-${plan.planType}`}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="Opens Express to add your plan file"
        className="flex-row items-start gap-3 rounded-card bg-surface-variant"
        style={({ pressed }) => ({
          borderWidth: 2,
          borderColor: colors.actionYellow,
          padding: pad - 2,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <View style={{ width: PHOTO_SIZE }} className="shrink-0">
          <SamplePhoto
            url={thumbUrl}
            expiresAt={listing?.photos[0]?.downloadUrlExpiresAt}
            fileId={thumbCacheKey}
            onStale={onStalePhoto}
            altText={listing?.photos[0]?.altText ?? name}
            emptyLabel="No sample"
            interactive={false}
            frame="plain"
          />
        </View>
        <View className="min-w-0 flex-1 gap-1.5">
          <View className="flex-row items-start gap-2">
            <Text className="min-w-0 flex-1 text-body-lg font-bold text-text-primary" numberOfLines={3}>
              {name}
            </Text>
            {listing ? (
              <View className="shrink-0 items-end">
                <GridgoPrice
                  clientMinor={listing.clientFromPriceMinor ?? null}
                  supplierMinor={listing.fromPriceMinor}
                  prefix="from "
                  className="text-body font-bold text-text-primary"
                  numberOfLines={1}
                  waitingWidth="w-16"
                />
                <Text className="text-right text-body text-text-secondary" numberOfLines={1}>
                  {unit}
                </Text>
              </View>
            ) : null}
          </View>
          <ExpressPill />
          <Text className="text-body text-text-secondary" numberOfLines={2}>
            {plan.line}
          </Text>
          {hours ? (
            <ShopHoursLine view={hours} />
          ) : (
            <Text className="text-body font-medium text-success">{PLAN_READY_LINE}</Text>
          )}
        </View>
      </Pressable>
      {fullPhoto ? <ExpandButton name={name} onPress={() => setViewing(true)} corner={pad + PHOTO_SIZE} /> : null}
      {fullPhoto ? (
        <PlanSampleViewer
          open={viewing}
          title={name}
          line={plan.line}
          uri={fullPhoto}
          fileId={fileId}
          alt={listing?.photos[0]?.altText ?? name}
          onClose={() => setViewing(false)}
          onPrint={() => {
            setViewing(false);
            onPress();
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * The same card on the wall of samples: the highlight and the arrow on the
 * photo, and the copy kept to the wall's reserved slots so it lines up with
 * any neighbour.
 */
export function PlanExpressTile({ name, plan, listing, hours, onPress, onStalePhoto }: Props) {
  const colors = useThemeColors();
  const { fontScale } = useWindowDimensions();
  const slots = sampleCardSlots(fontScale, true);
  const [viewing, setViewing] = useState(false);
  const [width, setWidth] = useState<number | null>(null);
  const { photo, thumbUrl, thumbCacheKey, fileId, unit, label } = usePlanCardFacts({ name, plan, listing, hours });
  const fullPhoto = photo ?? thumbUrl;
  // The photo is square inside a 2 pt border and 8 pt of padding.
  const photoEdge = width != null ? width - 2 * TILE_INSET : null;

  return (
    <View testID={`plan-express-${plan.planType}`} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="Opens Express to add your plan file"
        className="overflow-hidden rounded-card bg-surface-variant"
        style={({ pressed }) => ({ borderWidth: 2, borderColor: colors.actionYellow, opacity: pressed ? 0.7 : 1 })}
      >
        <View className="p-2">
          <SamplePhoto
            url={thumbUrl}
            expiresAt={listing?.photos[0]?.downloadUrlExpiresAt}
            fileId={thumbCacheKey}
            onStale={onStalePhoto}
            altText={listing?.photos[0]?.altText ?? name}
            emptyLabel="No sample"
            interactive={false}
            frame="plain"
          />
          <View pointerEvents="none" className="absolute left-4 right-4 top-4 items-start gap-1" aria-hidden>
            <ExpressPill />
            {hours ? <ShopHoursLine view={hours} pill /> : null}
          </View>
        </View>
        <View className="px-3 pb-3">
          <View style={{ height: slots.copy, gap: spacing.xs, overflow: "hidden" }}>
            <View style={{ height: slots.name, overflow: "hidden" }}>
              <Text className="font-bold text-text-primary" numberOfLines={2} style={textSlot}>
                {name}
              </Text>
            </View>
            <View style={{ height: slots.examples, overflow: "hidden" }}>
              <Text className="text-text-secondary" numberOfLines={1} style={captionSlot}>
                {plan.line}
              </Text>
              {hours ? null : (
                <Text className="font-bold text-success" numberOfLines={1} style={captionSlot}>
                  {PLAN_READY_LINE}
                </Text>
              )}
            </View>
            <View style={{ height: slots.price, overflow: "hidden" }}>
              {listing ? (
                <>
                  <GridgoPrice
                    clientMinor={listing.clientFromPriceMinor ?? null}
                    supplierMinor={listing.fromPriceMinor}
                    prefix="from "
                    className="font-bold text-text-primary"
                    style={textSlot}
                    numberOfLines={1}
                    waitingWidth="w-20"
                  />
                  <Text className="text-text-muted" numberOfLines={1} style={captionSlot}>
                    {unit}
                  </Text>
                </>
              ) : null}
            </View>
          </View>
        </View>
      </Pressable>
      {fullPhoto && photoEdge != null ? (
        <ExpandButton name={name} onPress={() => setViewing(true)} corner={TILE_INSET + photoEdge} />
      ) : null}
      {fullPhoto ? (
        <PlanSampleViewer
          open={viewing}
          title={name}
          line={plan.line}
          uri={fullPhoto}
          fileId={fileId}
          alt={listing?.photos[0]?.altText ?? name}
          onClose={() => setViewing(false)}
          onPrint={() => {
            setViewing(false);
            onPress();
          }}
        />
      ) : null}
    </View>
  );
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

/** The Documents Express card's badge. */
function ExpressPill() {
  const colors = useThemeColors();
  return (
    <View testID="plan-express-badge" className="flex-row items-center gap-1 self-start rounded-pill bg-action-yellow px-2.5 py-0.5">
      <Zap size={12} color={colors.actionYellowOn} fill={colors.actionYellowOn} strokeWidth={2} />
      <Text className="text-caption font-bold text-action-yellow-on" style={{ letterSpacing: 0.8 }}>
        EXPRESS
      </Text>
    </View>
  );
}

/**
 * The small round arrow on the photo's bottom-right corner. `corner` is that
 * corner's distance from the card's top-left, on both axes: the photo is
 * square and starts as far in from the top as from the left.
 */
function ExpandButton({ name, onPress, corner }: { name: string; onPress: () => void; corner: number }) {
  const offset = corner - EXPAND_INSET - (EXPAND_HIT + EXPAND_DISC) / 2;
  return (
    <Pressable
      onPress={onPress}
      testID="plan-express-expand"
      accessibilityRole="button"
      accessibilityLabel={`Enlarge the ${name} sample`}
      accessibilityHint="Opens the sample full screen so you can pinch to zoom"
      className="absolute items-center justify-center"
      style={{ left: offset, top: offset, width: EXPAND_HIT, height: EXPAND_HIT }}
    >
      <View
        className="items-center justify-center rounded-pill"
        style={{ width: EXPAND_DISC, height: EXPAND_DISC, backgroundColor: fileViewer.canvas }}
      >
        <Maximize2 size={15} color={fileViewer.ink} strokeWidth={2.25} />
      </View>
    </Pressable>
  );
}

/** What both drawings of the card read: the photo, its thumbnail, the unit, and the spoken label. */
function usePlanCardFacts({ name, plan, listing, hours }: Pick<Props, "name" | "plan" | "listing" | "hours">) {
  const rate = useServiceFeeRateBps();
  const first = listing?.photos[0];
  const photo = first ? samplePhotoUri(first) : null;
  const thumbUrl = first ? samplePhotoUri(first, "thumb") : null;
  const thumbCacheKey = first ? samplePhotoCacheKey(first, "thumb") : null;
  const fileId = first?.fileId ?? null;
  const unit = listing ? unitLine(listing) : null;
  const price = listing
    ? `from ${gridgoPriceLabel(listing.fromPriceMinor, rate, listing.clientFromPriceMinor)} ${unit}`
    : null;
  const label = [name, "Express", plan.line, hours ? shopHoursSpoken(hours) : PLAN_READY_LINE, price]
    .filter(Boolean)
    .join(", ");
  return { photo, thumbUrl, thumbCacheKey, fileId, unit, label };
}
