import { Image } from "expo-image";
import { ChevronDown, FileText } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";

import { SkeletonBlock } from "@/components/Skeleton";
import { PageSelectionSheet } from "@/components/express/PageSelectionSheet";
import type { ThumbView } from "@/hooks/useExpressPageThumbs";
import { useThemeColors } from "@/hooks/useTheme";
import type { StoredFile } from "@/lib/api";
import { filePageCount, type ExpressPrint } from "@/lib/express";
import { nextThumbWindow } from "@/lib/expressPageThumbs";
import {
  lightLimitPercent,
  PREVIEW_NOT_PREPARED,
  tierCounts,
  tierTag,
  togglePage,
  type PageTier,
  type PageView,
} from "@/lib/expressPreview";
import { pinPesos } from "@/lib/printerMap";
import { useExpress, type FromPrice } from "@/store/express";

const THUMB_WIDTH = 68;
const THUMB_HEIGHT = 88;
const THUMB_GAP = 8;

/**
 * Real rendered page thumbnail from `POST /express/preview`.
 * Shows the actual page image once loaded, a skeleton while rendering, or a
 * clean minimal paper tile with the page number when no preview image exists
 * — never fake schematic bars or lines.
 */
function RealPageThumb({
  page,
  thumb,
  ring,
  bw,
  onError,
}: {
  page: number;
  thumb: ThumbView;
  ring: "none" | "info" | "yellow";
  bw: boolean;
  onError: () => void;
}) {
  const colors = useThemeColors();
  const borderColor = ring === "info" ? colors.info : ring === "yellow" ? colors.actionYellow : colors.outline;
  return (
    <View
      className="overflow-hidden rounded-sm bg-slip-paper"
      style={{
        width: THUMB_WIDTH,
        height: THUMB_HEIGHT,
        borderWidth: ring === "none" ? 1 : 2.5,
        borderColor,
      }}
    >
      {thumb.kind === "image" ? (
        <Image
          source={{ uri: thumb.uri, cacheKey: thumb.cacheKey }}
          cachePolicy="memory-disk"
          contentFit="contain"
          style={{ width: "100%", height: "100%", ...(bw ? { filter: [{ grayscale: 1 }] } : {}) }}
          onError={onError}
          testID={`preview-page-thumb-${page}`}
          accessibilityIgnoresInvertColors
        />
      ) : thumb.kind === "loading" ? (
        <View className="flex-1" testID={`preview-page-loading-${page}`}>
          <SkeletonBlock className="h-full w-full" />
        </View>
      ) : (
        <View className="flex-1 items-center justify-center gap-1 bg-surface-variant" testID={`preview-page-fallback-${page}`}>
          <FileText size={20} color={colors.textMuted} strokeWidth={1.75} aria-hidden />
          <Text className="text-caption font-medium text-text-muted">{page}</Text>
        </View>
      )}
    </View>
  );
}

/** CLR | B&W under a page in Choose, with space to hit each half independently. */
function PageSwitch({ page, colour, width, onChange }: { page: number; colour: boolean; width: number; onChange: (colour: boolean) => void }) {
  return (
    <View className="flex-row overflow-hidden rounded-pill bg-surface-variant" style={{ width }} accessibilityRole="radiogroup" accessibilityLabel={`Page ${page}`}>
      {[
        { value: true, label: "CLR", spoken: "colour" },
        { value: false, label: "B&W", spoken: "black and white" },
      ].map((option) => {
        const selected = option.value === colour;
        return (
          <Pressable
            key={option.label}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`Page ${page} in ${option.spoken}`}
            className={
              selected
                ? option.value
                  ? "min-h-12 flex-1 items-center justify-center rounded-pill bg-action-yellow"
                  : "min-h-12 flex-1 items-center justify-center rounded-pill bg-accent"
                : "min-h-12 flex-1 items-center justify-center"
            }
          >
            <Text
              className={
                selected ? (option.value ? "font-bold text-action-yellow-on" : "font-bold text-accent-on") : "text-text-muted"
              }
              style={{ fontSize: 12, lineHeight: 16 }}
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

function tagClass(tier: PageTier): string {
  return tier === "light" ? "text-caption font-medium text-info" : tier === "full" ? "text-caption font-bold text-brand" : "text-caption text-text-muted";
}

function CountBox({ value, label, detail, ring }: { value: number; label: string; detail?: string; ring?: "info" | "yellow" }) {
  return (
    <View
      className={
        ring === "info"
          ? "flex-1 items-center rounded-card border-2 border-info bg-surface py-2"
          : ring === "yellow"
            ? "flex-1 items-center rounded-card border-2 border-action-yellow bg-surface py-2"
            : "flex-1 items-center rounded-card bg-surface py-2"
      }
      accessible
      accessibilityLabel={`${value} ${label}${detail ? `, ${detail}` : ""}`}
    >
      <Text className="text-h3 font-bold text-text-primary">{value}</Text>
      <Text className="text-caption text-text-secondary">{label}</Text>
      {detail ? <Text className="text-caption text-text-secondary">{detail}</Text> : null}
    </View>
  );
}

/** The price once it is known; null while it loads or when no shop priced it, so no line ever reads "…" (UX review C-03). */
export function priceWords(price: FromPrice | undefined): string | null {
  if (!price || price.status === "loading" || price.status === "error" || price.minor == null) return null;
  return pinPesos(price.minor);
}

/** The pages could not be prepared: said plainly, with a way to ask again. */
export function PreviewNotPrepared({ onRetry }: { onRetry: () => void }) {
  return (
    <View className="items-start gap-1 rounded-card bg-surface-variant px-4 pb-2 pt-4">
      <Text className="text-body text-error" accessibilityRole="alert">
        {PREVIEW_NOT_PREPARED}
      </Text>
      <Pressable
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel="Try preparing the pages again"
        className="min-h-11 justify-center"
      >
        <Text className="text-body font-bold text-text-primary underline">Try again</Text>
      </Pressable>
    </View>
  );
}

export function ColourPages({
  file,
  print,
  views,
  lightMaxBps,
  allBwPrice,
  thumbFor,
  onThumbError,
  windowEnd,
  onExtendWindow,
  onOpenPage,
  checking = true,
}: {
  file: StoredFile;
  print: ExpressPrint;
  views: PageView[] | null;
  /** Off once GRIDGO said it could not prepare the pages: nothing is being checked any more. */
  checking?: boolean;
  lightMaxBps: number;
  allBwPrice: FromPrice | undefined;
  thumbFor: (index: number) => ThumbView;
  onThumbError: (index: number) => void;
  windowEnd: number;
  onExtendWindow: (nextEnd: number) => void;
  onOpenPage: (page: number) => void;
}) {
  const colors = useThemeColors();
  const [editing, setEditing] = useState(false);
  const { fontScale } = useWindowDimensions();
  const total = filePageCount(file) ?? 1;
  const change = (next: Partial<ExpressPrint>) => useExpress.getState().changePrint(file.fileId, next);
  const choose = print.colourMode === "choose";
  const counts = views ? tierCounts(views) : null;
  const itemWidth = choose ? Math.max(96, Math.ceil(80 * fontScale)) : Math.max(THUMB_WIDTH, Math.ceil(58 * fontScale));
  const bwPrice = priceWords(allBwPrice);

  const onStripScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement } = event.nativeEvent;
    const next = nextThumbWindow(windowEnd, contentOffset.x, layoutMeasurement.width, itemWidth + THUMB_GAP, views?.length ?? total);
    if (next > windowEnd) onExtendWindow(next);
  };

  return (
    <View className="gap-2">
      {choose ? (
        <Text className="text-body text-text-secondary">
          Set each page to colour (CLR) or B&amp;W.
        </Text>
      ) : null}

      {views ? (
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={100}
          onScroll={onStripScroll}
          contentContainerStyle={{ gap: THUMB_GAP, paddingVertical: 2 }}
        >
          {views.map((view, index) => {
            const ring = choose ? (view.chosen && view.tier !== "bw" ? "yellow" : "none") : view.tier === "light" ? "info" : view.tier === "full" ? "yellow" : "none";
            const bw = print.colourMode === "all_bw" || (choose && !view.chosen);
            return (
              <View key={view.page} className="items-center gap-1" style={{ width: itemWidth }}>
                <Pressable
                  onPress={() => onOpenPage(view.page)}
                  accessibilityRole="button"
                  accessibilityLabel={`Page ${view.page}, ${tierTag(view.tier)}. Open full screen`}
                >
                  <RealPageThumb
                    page={view.page}
                    thumb={thumbFor(index)}
                    ring={ring}
                    bw={bw}
                    onError={() => onThumbError(index)}
                  />
                </Pressable>
                {choose ? (
                  <>
                    <Text
                      className="text-center text-caption text-text-secondary"
                      numberOfLines={1}
                    >
                      {view.youSet ? `${view.page} · you set` : `${view.page}`}
                    </Text>
                    <PageSwitch
                      page={view.page}
                      width={itemWidth}
                      colour={view.chosen}
                      onChange={(colour) => {
                        change({ colourPages: togglePage(print.colourPages, view.page, total, colour) });
                      }}
                    />
                  </>
                ) : (
                  <Text className={tagClass(view.tier)} numberOfLines={1}>
                    {view.page} · {tierTag(view.tier)}
                  </Text>
                )}
              </View>
            );
          })}
        </ScrollView>
      ) : !checking ? null : (
        <View className="items-center justify-center rounded-card bg-surface-variant px-4 py-6" accessibilityLiveRegion="polite">
          <Text className="text-body text-text-secondary">
            Checking colour on {print.pageRange ? "selected pages" : `${total} ${total === 1 ? "page" : "pages"}`}…
          </Text>
        </View>
      )}

      {choose ? (
        <>
          <Pressable
            className="min-h-12 flex-row items-center gap-2 rounded-field border border-outline bg-surface px-3 py-2"
            onPress={() => setEditing(true)}
            accessibilityRole="button"
            accessibilityLabel={`Colour pages: ${print.colourPages || "None"}. Edit page numbers`}
          >
            <Text className="shrink text-body font-medium text-text-primary">Colour pages</Text>
            <Text className="min-w-0 flex-1 text-right text-body text-text-secondary" numberOfLines={2}>
              {print.colourPages || "None"}
            </Text>
            <ChevronDown size={16} color={colors.textSecondary} aria-hidden />
          </Pressable>
          {editing ? <PageSelectionSheet key={print.fileId} file={file} print={print} colour onClose={() => setEditing(false)} /> : null}
          {counts ? <View className="flex-row rounded-card bg-surface-variant px-2 py-2">
            {(["bw", "light", "full"] as PageTier[]).map((tier) => (
              <View key={tier} className="flex-1 items-center" accessible accessibilityLabel={`${counts[tier]} ${tier === "bw" ? "B&W" : tier === "light" ? "Light colour" : "Full colour"}`}>
                <Text className="text-h3 font-bold text-text-primary">{counts[tier]}</Text>
                <Text className="text-body text-text-secondary">{tier === "bw" ? "B&W" : tier === "light" ? "Light colour" : "Full colour"}</Text>
              </View>
            ))}
          </View> : null}
        </>
      ) : counts ? (
        print.colourMode === "all_bw" ? (
          <Text className="text-body font-medium text-text-primary" accessibilityLiveRegion="polite">
            {counts.bw} {counts.bw === 1 ? "page" : "pages"} in black and white
          </Text>
        ) : (
          <View className="gap-2">
            <Text className="text-body font-bold text-text-primary">Colour by page</Text>
            <View className="flex-row gap-2">
              <CountBox value={counts.bw} label="B&W" />
              <CountBox value={counts.light} label="Light colour" detail={`up to ${lightLimitPercent(lightMaxBps)}`} ring="info" />
              <CountBox value={counts.full} label="Full colour" detail={`over ${lightLimitPercent(lightMaxBps)}`} ring="yellow" />
            </View>
            <Text className="text-caption text-text-secondary">
              Priced by strong colour per page. Greys and pale shades count as B&amp;W.
            </Text>
            {bwPrice ? <Text className="text-body font-medium text-text-primary">All B&amp;W from {bwPrice} nearby</Text> : null}
          </View>
        )
      ) : null}
    </View>
  );
}
