import { Image } from "expo-image";
import { FileText } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, Switch, Text, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";

import { SkeletonBlock } from "@/components/Skeleton";
import { claimSlip } from "@/constants/theme";
import type { ThumbView } from "@/hooks/useExpressPageThumbs";
import { useThemeColors } from "@/hooks/useTheme";
import type { StoredFile } from "@/lib/api";
import { filePageCount, type ExpressPrint } from "@/lib/express";
import { nextThumbWindow } from "@/lib/expressPageThumbs";
import {
  lightLimitPercent,
  normalColourPages,
  parsePageList,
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
const THUMB_STRIDE = THUMB_WIDTH + THUMB_GAP;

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

/** CLR | B&W under a page in Choose, as wide as the page above it. */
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
            hitSlop={{ top: 10, bottom: 10 }}
            className={
              selected
                ? option.value
                  ? "flex-1 items-center rounded-pill bg-action-yellow py-0.5"
                  : "flex-1 items-center rounded-pill bg-accent py-0.5"
                : "flex-1 items-center py-0.5"
            }
          >
            <Text
              className={
                selected ? (option.value ? "font-bold text-action-yellow-on" : "font-bold text-accent-on") : "text-text-muted"
              }
              style={{ fontSize: 10, lineHeight: 14 }}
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

/**
 * Inline per-page colour strip and summary inside the unified Express Preview
 * screen for multi-page documents. Renders real per-page thumbnails in a
 * horizontal strip; Auto and All B&W show the measured breakdown and B&W
 * switch, while Choose adds per-page CLR | B&W toggles and a page-number input.
 */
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
  const [typed, setTyped] = useState<string | null>(null);
  const total = filePageCount(file) ?? 1;
  const change = (next: Partial<ExpressPrint>) => useExpress.getState().changePrint(file.fileId, next);
  const choose = print.colourMode === "choose";
  const counts = views ? tierCounts(views) : null;
  const measured = views ? tierCounts(views.map((view) => ({ tier: view.measured }))) : null;
  const typedError = typed != null && parsePageList(typed, total) == null ? `Use page numbers from 1 to ${total}, e.g. 8, 12.` : null;
  const bwPrice = priceWords(allBwPrice);

  const onStripScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement } = event.nativeEvent;
    const next = nextThumbWindow(windowEnd, contentOffset.x, layoutMeasurement.width, THUMB_STRIDE, total);
    if (next > windowEnd) onExtendWindow(next);
  };

  return (
    <View className="gap-2">
      {choose ? (
        <Text className="text-body text-text-secondary">
          Tap CLR or B&W under any page. Colour pages are priced by how much colour they have.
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
              <View key={view.page} className="items-center gap-1" style={{ width: THUMB_WIDTH }}>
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
                      style={view.youSet ? { fontSize: 10, width: THUMB_WIDTH + THUMB_GAP, marginHorizontal: -THUMB_GAP / 2 } : undefined}
                      numberOfLines={1}
                    >
                      {view.youSet ? `${view.page} · you set` : `${view.page}`}
                    </Text>
                    <PageSwitch
                      page={view.page}
                      width={THUMB_WIDTH}
                      colour={view.chosen}
                      onChange={(colour) => {
                        setTyped(null);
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
            Checking colour on {total} {total === 1 ? "page" : "pages"}…
          </Text>
        </View>
      )}

      {choose ? (
        <>
          <View className="flex-row items-center gap-3 rounded-card bg-surface-variant px-3 py-2">
            <Text className="text-body-lg text-text-secondary">Colour pages</Text>
            <TextInput
              value={typed ?? print.colourPages}
              onChangeText={(text) => {
                setTyped(text);
                if (parsePageList(text, total) != null) change({ colourPages: normalColourPages(text) });
              }}
              onBlur={() => setTyped(null)}
              placeholder="None"
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Colour pages, or type page numbers"
              keyboardType="numbers-and-punctuation"
              className="min-h-11 min-w-0 flex-1 rounded-field border border-outline bg-canvas text-body-lg font-bold text-text-primary"
              style={{ paddingStart: 12, paddingEnd: 12, includeFontPadding: false }}
            />
            <Text className="w-24 text-caption text-text-secondary">or type page numbers</Text>
          </View>
          {typedError ? (
            <Text className="text-caption text-error" accessibilityRole="alert">
              {typedError}
            </Text>
          ) : null}
          <View className="flex-row rounded-card bg-surface-variant px-2 py-2">
            {(["bw", "light", "full"] as PageTier[]).map((tier) => (
              <View key={tier} className="flex-1 items-center" accessible accessibilityLabel={`${counts?.[tier] ?? 0} ${tier === "bw" ? "B&W" : tier === "light" ? "Light colour" : "Full colour"}`}>
                <Text className="text-h3 font-bold text-text-primary">{counts?.[tier] ?? "–"}</Text>
                <Text className="text-body text-text-secondary">{tier === "bw" ? "B&W" : tier === "light" ? "Light colour" : "Full colour"}</Text>
              </View>
            ))}
          </View>
        </>
      ) : (
        <>
          {/* The counts are a result: drawn only once the check has one, never "checked · 0 · 0 · 0" while it runs (UX review C-02). */}
          {measured ? (
            <View className="gap-2 rounded-card bg-surface-variant p-3">
              <Text className="text-body-lg font-bold text-text-primary">GRIDGO checked the colour on every page</Text>
              <View className="flex-row gap-2">
                <CountBox value={measured.bw} label="B&W" />
                <CountBox value={measured.light} label="Light colour" detail={`up to ${lightLimitPercent(lightMaxBps)}`} ring="info" />
                <CountBox value={measured.full} label="Full colour" detail={`over ${lightLimitPercent(lightMaxBps)}`} ring="yellow" />
              </View>
              <Text className="text-body text-text-secondary">
                Each page is priced by its own colour. Only strong colour counts. Greys and light shades print as B&W.
              </Text>
            </View>
          ) : null}
          <View className="flex-row items-center gap-3 rounded-card border border-outline px-3 py-2">
            <View className="min-w-0 flex-1">
              <Text className="text-body-lg font-medium text-text-primary">Print everything in B&W</Text>
              <Text className="text-body text-text-secondary">{bwPrice ? `Cheapest · from ${bwPrice} nearby` : "Cheapest"}</Text>
            </View>
            <Switch
              value={print.colourMode === "all_bw"}
              onValueChange={(on) => change({ colourMode: on ? "all_bw" : "auto" })}
              accessibilityLabel="Print everything in B&W"
              trackColor={{ false: colors.textMuted, true: colors.accent }}
              thumbColor={claimSlip.paper}
            />
          </View>
        </>
      )}
    </View>
  );
}
