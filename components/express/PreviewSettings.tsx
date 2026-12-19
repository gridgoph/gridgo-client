import { ChevronDown, MessageSquareText, Minus, Plus, RectangleHorizontal, RectangleVertical, RotateCw } from "lucide-react-native";
import { useState } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";

import { SecondaryButton } from "@/components/SecondaryButton";
import { ColourPages, PreviewNotPrepared } from "@/components/express/ColourPages";
import { ChoiceChips } from "@/components/express/ExpressChrome";
import { LockedChoice, Overline, PanelButton, PreviewFileCard, Segmented, type SegmentOption } from "@/components/express/PreviewParts";
import { PaperOriginalPreviewCard } from "@/components/express/PaperOriginalCard";
import type { PaperOriginal } from "@/lib/scanCopy";
import { TextField } from "@/components/form/TextField";
import { Sheet } from "@/components/Sheet";
import { fileViewer } from "@/constants/theme";
import { useExpressPageThumbs } from "@/hooks/useExpressPageThumbs";
import { useThemeColors } from "@/hooks/useTheme";
import type { ExpressPreviewFile, StoredFile } from "@/lib/api";
import { pageRangeError } from "@/lib/documentPages";
import {
  EXPRESS_MAX_COPIES,
  EXPRESS_NOTE_MAX,
  filePageCount,
  needsA3Choice,
  type ExpressColourMode,
  type ExpressOrientation,
  type ExpressPlanType,
  type ExpressPrint,
  type ExpressProduct,
} from "@/lib/express";
import { THUMB_INITIAL_WINDOW } from "@/lib/expressPageThumbs";
import {
  colourHelp,
  COLOUR_MODE_OPTIONS,
  DOCUMENT_PAPERS,
  LIGHT_MAX_BPS_DEFAULT,
  measuredColourPages,
  ORIENTATION_OPTIONS,
  planHelp,
  PLAN_SIZES,
  planSizeLabel,
  PLAN_TYPES,
  PREVIEW_LAYOUTS,
  previewLayoutLabel,
  type PageView,
} from "@/lib/expressPreview";
import { pinPesos } from "@/lib/printerMap";
import { useExpress, type FromPrice } from "@/store/express";

/** Below this window height the settings keep one screen by moving orientation and layout into bottom panels. */
export const SHORT_SCREEN = 800;
/** Plans carry two rows of sizes: their layout moves to a panel on a phone shorter than this. */
export const PLANS_SHORT_SCREEN = 900;

function orientationLabel(orientation: ExpressOrientation): string {
  return ORIENTATION_OPTIONS.find((option) => option.value === orientation)?.label ?? orientation;
}

const PRODUCTS: SegmentOption<ExpressProduct>[] = [
  { value: "documents", label: "Documents" },
  { value: "plans", label: "Plans" },
];

const ORIENTATION_ICONS: Record<ExpressOrientation, (color: string) => React.ReactNode> = {
  auto: (color) => <RotateCw size={15} color={color} strokeWidth={2.25} aria-hidden />,
  portrait: (color) => <RectangleVertical size={17} color={color} strokeWidth={2} aria-hidden />,
  landscape: (color) => <RectangleHorizontal size={17} color={color} strokeWidth={2} aria-hidden />,
};

/** A page with its picture placed the way the layout places it. */
function LayoutGlyph({ layout, color }: { layout: ExpressPrint["layout"]; color: string }) {
  const inner =
    layout === "fit_to_paper"
      ? { left: 2, top: 2, width: 10, height: 16 }
      : layout === "actual_size_centered"
        ? { left: 3.5, top: 6, width: 7, height: 8 }
        : { left: 1.5, top: 1.5, width: 7, height: 8 };
  return (
    <View style={{ width: 16, height: 22, borderWidth: 1.5, borderColor: color, borderRadius: 2 }}>
      <View style={{ position: "absolute", ...inner, backgroundColor: color, opacity: 0.55, borderRadius: 1 }} />
    </View>
  );
}

/** A plan's page: white with ink lines, ink lines in blue, or blue paper. */
function PlanGlyph({ type, color }: { type: ExpressPlanType; color: string }) {
  const blue = type !== "whiteprint";
  return (
    <View
      style={{
        width: 16,
        height: 21,
        borderWidth: 1.5,
        borderColor: blue ? fileViewer.blueInk : color,
        borderRadius: 2,
        backgroundColor: type === "blue_paper" ? fileViewer.bluePaper : "transparent",
        padding: 2.5,
        gap: 2,
        justifyContent: "center",
      }}
    >
      {[1, 0.8, 1].map((share, index) => (
        <View key={index} style={{ height: 1.5, width: `${share * 100}%`, backgroundColor: blue ? fileViewer.blueInk : color }} />
      ))}
    </View>
  );
}

/** The line under colour: how it is priced, or the fallback when GRIDGO could not prepare the file. */
function HelpLine({ fallback, children }: { fallback: string | null; children: string }) {
  return fallback ? (
    <Text className="text-caption text-warning" accessibilityRole="alert">
      {fallback}
    </Text>
  ) : (
    <Text className="text-caption text-text-secondary">{children}</Text>
  );
}

/** Paper: the name over its size, four across. */
function PaperChips({
  options,
  value,
  onChange,
}: {
  options: { value: ExpressPrint["paper"]; label: string; detail: string }[];
  value: ExpressPrint["paper"] | null;
  onChange: (paper: ExpressPrint["paper"]) => void;
}) {
  return (
    <View className="flex-row gap-2" accessibilityRole="radiogroup" accessibilityLabel="Paper">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${option.label}, ${option.detail}`}
            className={
              selected
                ? "min-h-[50px] flex-1 items-center justify-center rounded-card border border-accent bg-accent px-0.5"
                : "min-h-[50px] flex-1 items-center justify-center rounded-card border border-outline bg-surface px-0.5"
            }
          >
            <Text className={selected ? "text-body-lg font-bold text-accent-on" : "text-body-lg font-bold text-text-primary"}>{option.label}</Text>
            <Text
              className={selected ? "text-accent-on" : "text-text-secondary"}
              style={{ fontSize: 11, lineHeight: 14 }}
              numberOfLines={1}
            >
              {option.detail}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * One plan type's card line, each state said in its own words (review of
 * C-11): a quote that never started is priced on the next step, one still
 * out is being checked, one that failed says so, and a type no shop near the
 * client prices says that. Never a bare "from …" that waits forever.
 */
export function planFromLine(price: FromPrice | undefined): string {
  if (!price) return "Priced next";
  if (price.status === "loading") return "Checking price…";
  if (price.status === "error") return "Could not check";
  return price.minor != null ? `from ${pinPesos(price.minor)}` : "No shop nearby";
}

function LayoutChoices({ print, onChange }: { print: ExpressPrint; onChange: (layout: ExpressPrint["layout"]) => void }) {
  const colors = useThemeColors();
  return (
    <View className="flex-row gap-2" accessibilityRole="radiogroup" accessibilityLabel="Layout">
      {PREVIEW_LAYOUTS.map((option) => {
        const selected = option.value === print.layout;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
            className={
              selected
                ? "min-h-12 flex-1 flex-row items-center justify-center gap-2 rounded-card border-2 border-text-primary bg-surface px-2"
                : "min-h-12 flex-1 flex-row items-center justify-center gap-2 rounded-card border border-outline bg-surface px-2"
            }
          >
            <LayoutGlyph layout={option.value} color={colors.textPrimary} />
            <Text className="shrink text-body text-text-primary" numberOfLines={1}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Said once, under the type cards, when no plan type has a price near the client (UX review C-11). */
export const NO_PLAN_PRICES = "No shop prices plans near you right now";

/**
 * Every plan type confirmed with no shop price near the client: one sentence
 * instead of three. A failed or unstarted quote is not a confirmed "none".
 */
export function noPlanPrices(prices: Record<ExpressPlanType, FromPrice | undefined>): boolean {
  return PLAN_TYPES.every((option) => {
    const price = prices[option.value];
    return price?.status === "ready" && price.minor == null;
  });
}

function PlanTypeCards({ print, prices, onChange }: { print: ExpressPrint; prices: Record<ExpressPlanType, FromPrice | undefined>; onChange: (type: ExpressPlanType) => void }) {
  const colors = useThemeColors();
  const none = noPlanPrices(prices);
  return (
    <View className="gap-1">
      <View className="flex-row gap-2" accessibilityRole="radiogroup" accessibilityLabel="Type">
        {PLAN_TYPES.map((option) => {
          const selected = option.value === print.planType;
          const from = none ? null : planFromLine(prices[option.value]);
          return (
            <Pressable
              key={option.value}
              onPress={() => onChange(option.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={from ? `${option.label}, ${from}` : option.label}
              // Glyph, name and price line each take the card's whole width
              // and wrap rather than clip: a card is about 105 px wide on a
              // 360 px phone (re-check of C-11).
              className={
                selected
                  ? "min-h-[52px] flex-1 gap-1 rounded-card border border-accent bg-accent px-2 py-2"
                  : "min-h-[52px] flex-1 gap-1 rounded-card border border-outline bg-surface px-2 py-2"
              }
            >
              <PlanGlyph type={option.value} color={selected ? colors.accentOn : colors.textPrimary} />
              <Text className={selected ? "text-body font-bold text-accent-on" : "text-body font-bold text-text-primary"} numberOfLines={2}>
                {option.label}
              </Text>
              {from ? (
                <Text className={selected ? "text-caption text-accent-on" : "text-caption text-text-secondary"} numberOfLines={2}>
                  {from}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {none ? <Text className="text-caption text-text-secondary">{NO_PLAN_PRICES}</Text> : null}
    </View>
  );
}

function CopiesStepper({ print }: { print: ExpressPrint }) {
  const colors = useThemeColors();
  const set = (next: number) =>
    useExpress.getState().changePrint(print.fileId, { copies: Math.min(EXPRESS_MAX_COPIES, Math.max(1, next)) });
  const copies = print.copies;
  return (
    <View
      className="min-h-12 flex-[1.15] flex-row items-center justify-between rounded-card border border-outline bg-surface"
      accessibilityLabel={`Copies, ${copies}`}
    >
      <Pressable
        onPress={() => set(copies - 1)}
        disabled={copies <= 1}
        accessibilityRole="button"
        accessibilityLabel="One copy fewer"
        hitSlop={{ left: 4, right: 4 }}
        className={copies <= 1 ? "gg-disabled h-11 w-9 items-center justify-center" : "h-11 w-9 items-center justify-center"}
      >
        <Minus size={18} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
      </Pressable>
      <Text className="min-w-0 flex-shrink text-body font-medium text-text-primary" numberOfLines={1}>
        {copies} {copies === 1 ? "copy" : "copies"}
      </Text>
      <Pressable
        onPress={() => set(copies + 1)}
        disabled={copies >= EXPRESS_MAX_COPIES}
        accessibilityRole="button"
        accessibilityLabel="One copy more"
        hitSlop={{ left: 4, right: 4 }}
        className="h-11 w-9 items-center justify-center"
      >
        <Plus size={18} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
      </Pressable>
    </View>
  );
}

function PagesSheet({ file, print, open, onClose }: { file: StoredFile; print: ExpressPrint; open: boolean; onClose: () => void }) {
  const total = filePageCount(file) ?? 1;
  const [draft, setDraft] = useState(print.pageRange ?? "");
  const [ranged, setRanged] = useState(print.pageRange != null);
  const error = ranged ? pageRangeError(draft, total) : null;
  return (
    <Sheet open={open} onClose={onClose} title="Pages" subtitle={`${file.originalFilename} has ${total} ${total === 1 ? "page" : "pages"}.`}>
      <View className="gap-3 px-4 pb-2 pt-4">
        <ChoiceChips
          label="Pages"
          options={[
            { value: "all", label: `All ${total}` },
            { value: "range", label: "Choose pages" },
          ]}
          value={ranged ? "range" : "all"}
          onChange={(value) => {
            setRanged(value === "range");
            if (value === "all") useExpress.getState().changePrint(file.fileId, { pageRange: null });
          }}
        />
        {ranged ? (
          <View className="gap-1">
            <TextField
              value={draft}
              onChangeText={(text) => {
                setDraft(text);
                const ok = text.trim() && !pageRangeError(text, total);
                useExpress.getState().changePrint(file.fileId, { pageRange: ok ? text.trim() : null });
              }}
              placeholder="e.g. 1-3, 5"
              accessibilityLabel="Pages to print"
              keyboardType="numbers-and-punctuation"
              invalid={Boolean(error)}
            />
            {error ? <Text className="text-caption text-error">{error}</Text> : null}
          </View>
        ) : null}
        <SecondaryButton label="Done" onPress={onClose} />
      </View>
    </Sheet>
  );
}

function NoteSheet({ print, open, onClose }: { print: ExpressPrint; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Note for the shop">
      <View className="gap-3 px-4 pb-2 pt-4">
        <TextField
          value={print.note}
          onChangeText={(note) => useExpress.getState().changePrint(print.fileId, { note: note.slice(0, EXPRESS_NOTE_MAX) })}
          placeholder="For the shop, e.g. keep each copy together"
          accessibilityLabel="Note for the shop"
          maxLength={EXPRESS_NOTE_MAX}
        />
        <SecondaryButton label="Done" onPress={onClose} />
      </View>
    </Sheet>
  );
}

/** Pages, copies and the note on one row; pages and the note open bottom panels. */
function PagesCopiesNote({
  file,
  print,
  paperOriginal = null,
}: {
  file: StoredFile;
  print: ExpressPrint;
  paperOriginal?: PaperOriginal | null;
}) {
  const colors = useThemeColors();
  const [panel, setPanel] = useState<"pages" | "note" | null>(null);
  const total = paperOriginal ? paperOriginal.sheets : (filePageCount(file) ?? 1);
  const pagesLabel = paperOriginal
    ? `Pages: ${total}`
    : print.pageRange
      ? `Pages: ${print.pageRange}`
      : `Pages: All ${total}`;
  const noted = print.note.trim().length > 0;
  return (
    <View className="flex-row gap-2">
      {paperOriginal ? (
        <View
          accessible
          accessibilityLabel={`${total} ${total === 1 ? "sheet" : "sheets"} in your paper original`}
          className="min-h-12 flex-1 flex-row items-center justify-center rounded-card border border-outline bg-surface-variant px-2"
        >
          <Text className="shrink text-body-lg font-medium text-text-secondary" numberOfLines={1}>
            {pagesLabel}
          </Text>
        </View>
      ) : (
        <Pressable
          onPress={() => setPanel("pages")}
          accessibilityRole="button"
          accessibilityLabel={`${pagesLabel}. Change pages`}
          className="min-h-12 flex-1 flex-row items-center justify-center gap-1.5 rounded-card border border-outline bg-surface px-2"
        >
          <Text className="shrink text-body-lg font-medium text-text-primary" numberOfLines={1}>
            {pagesLabel}
          </Text>
          <ChevronDown size={16} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
        </Pressable>
      )}
      <CopiesStepper print={print} />
      <Pressable
        onPress={() => setPanel("note")}
        accessibilityRole="button"
        accessibilityLabel={noted ? `Note for the shop: ${print.note.trim()}` : "Add a note for the shop"}
        className={
          noted
            ? "min-h-12 w-12 items-center justify-center rounded-card border-2 border-text-primary bg-surface"
            : "min-h-12 w-12 items-center justify-center rounded-card border border-outline bg-surface"
        }
      >
        <MessageSquareText size={20} color={colors.textPrimary} strokeWidth={2} aria-hidden />
      </Pressable>
      {paperOriginal ? null : (
        <PagesSheet key={`${print.fileId}:${panel === "pages"}`} file={file} print={print} open={panel === "pages"} onClose={() => setPanel(null)} />
      )}
      <NoteSheet print={print} open={panel === "note"} onClose={() => setPanel(null)} />
    </View>
  );
}

/**
 * Preview's settings (CEB14BA0 screens 4, 4.1, 4.2): one screen, top to
 * bottom — file card, Documents or Plans, then the choices for that product,
 * layout, and pages · copies · note.
 */
export function PreviewSettings({
  file,
  print,
  paperOriginal = null,
  index,
  count,
  views,
  prepared = null,
  planPrices,
  a3Prices = null,
  allBwPrice,
  lightMaxBps = LIGHT_MAX_BPS_DEFAULT,
  fallback = null,
  onRetryPreview = null,
  onExpand,
  onOpenPage,
}: {
  file: StoredFile;
  print: ExpressPrint;
  paperOriginal?: PaperOriginal | null;
  index: number;
  count: number;
  /** Every printed page's colour, once GRIDGO has measured them. */
  views: PageView[] | null;
  /** Prepared preview result from `POST /express/preview` for loading real page thumbnails. */
  prepared?: ExpressPreviewFile | null;
  planPrices: Record<ExpressPlanType, FromPrice | undefined>;
  a3Prices?: { a3: FromPrice | undefined; a4: FromPrice | undefined } | null;
  /** Cheapest all-B&W near-you price for multi-page documents. */
  allBwPrice?: FromPrice;
  /** Light-colour threshold in basis points from platform settings. */
  lightMaxBps?: number;
  /** Said in the help line's place when GRIDGO could not prepare the file page by page. */
  fallback?: string | null;
  /** Set when GRIDGO could not prepare this file's pages: asks it to prepare them again. */
  onRetryPreview?: (() => void) | null;
  onExpand: () => void;
  /** Opens the full-screen viewer directly at the tapped 1-based page. */
  onOpenPage?: (page: number) => void;
}) {
  const choosesPrinter = useExpress((state) => state.whoPrints !== "off");
  const offersA3 = useExpress((state) => !state.group && !state.sample && state.whoPrints !== "off");
  const planOrientation = useExpress((state) => state.planOrientation);
  const sample = useExpress((state) => state.sample);
  const { height } = useWindowDimensions();
  const plansShort = height < PLANS_SHORT_SCREEN;
  const short = height < SHORT_SCREEN;
  const [panel, setPanel] = useState<"orientation" | "layout" | "size" | null>(null);
  const [windowState, setWindowState] = useState({ fileId: file.fileId, end: THUMB_INITIAL_WINDOW });
  const thumbWindow = windowState.fileId === file.fileId ? windowState.end : THUMB_INITIAL_WINDOW;
  const extendThumbWindow = (nextEnd: number) => {
    setWindowState((prev) => {
      const current = prev.fileId === file.fileId ? prev.end : THUMB_INITIAL_WINDOW;
      return nextEnd > current ? { fileId: file.fileId, end: nextEnd } : prev;
    });
  };
  const change = (next: Partial<ExpressPrint>) => useExpress.getState().changePrint(file.fileId, next);
  const plans = print.product === "plans";
  const askA3 = !paperOriginal && needsA3Choice(file, print, offersA3);
  const pages = paperOriginal ? paperOriginal.sheets : (filePageCount(file) ?? 1);
  const multiPageDoc = !plans && !paperOriginal && pages > 1;
  const thumbs = useExpressPageThumbs(prepared, multiPageDoc ? pages : 1, multiPageDoc ? thumbWindow : 1, !sample && !paperOriginal);
  // A GRIDGO that cannot turn a plan yet keeps Auto, which still follows each page.
  const orientationLocked = plans && !planOrientation;
  const orientationChoices = (
    <Segmented
      label="Orientation"
      options={ORIENTATION_OPTIONS.map((option) => {
        const locked = orientationLocked && option.value !== "auto";
        return { ...option, locked, icon: locked ? undefined : ORIENTATION_ICONS[option.value] };
      })}
      value={print.orientation}
      onChange={(orientation) => change({ orientation })}
    />
  );
  const layoutChoices = <LayoutChoices print={print} onChange={(layout) => change({ layout })} />;
  const sizeChoices = (
    <View className="gap-1.5">
      {[PLAN_SIZES.slice(0, 3), PLAN_SIZES.slice(3)].map((row, rowIndex) => (
        <ChoiceChips
          key={rowIndex}
          label={rowIndex === 0 ? "Size in inches" : "Size in A sizes"}
          options={row}
          value={print.planSize}
          onChange={(planSize) => change({ planSize })}
        />
      ))}
    </View>
  );
  const setColourMode = (colourMode: ExpressColourMode) => {
    const next: Partial<ExpressPrint> = { colourMode };
    // Choose starts where Auto is: the pages GRIDGO found colour on.
    if (colourMode === "choose" && print.colourMode !== "choose" && views) {
      next.colourPages = measuredColourPages(views);
    }
    change(next);
  };

  const pageOne = thumbs.thumbFor(0);

  return (
    <View className={plans ? "gap-1.5" : "gap-2"}>
      {paperOriginal ? (
        <PaperOriginalPreviewCard paperOriginal={paperOriginal} />
      ) : (
        <PreviewFileCard
          file={file}
          print={print}
          index={index}
          count={count}
          a3Prices={a3Prices}
          pageOneUri={pageOne.uri}
          pageOneCacheKey={pageOne.cacheKey}
          onExpand={onExpand}
        />
      )}
      <Segmented label="Product" options={PRODUCTS} value={print.product} onChange={(product) => useExpress.getState().setProduct(product)} />
      {plans ? (
        <>
          <View className="gap-1">
            <Overline>Type</Overline>
            <PlanTypeCards
              print={print}
              prices={planPrices}
              onChange={(planType) => change({ planType, ...(planType !== "whiteprint" ? { planColour: "bw" } : {}) })}
            />
          </View>
          {short ? (
            // A short phone keeps one screen: the sizes open as a bottom panel, in their own place.
            <View className="flex-row">
              <PanelButton label="Size" value={planSizeLabel(print.planSize)} onPress={() => setPanel("size")} />
            </View>
          ) : (
            <View className="gap-1">
              <Overline right="Each shop prices sizes">Size</Overline>
              {sizeChoices}
            </View>
          )}
          <View className="flex-row gap-3">
            <View className="flex-[1.15] gap-1">
              <Overline>Colour</Overline>
              {print.planType === "whiteprint" ? (
                <Segmented
                  label="Colour"
                  compact
                  options={[
                    { value: "bw", label: "B&W lines" },
                    { value: "colour", label: "Colour" },
                  ]}
                  value={print.planColour}
                  onChange={(planColour) => change({ planColour })}
                />
              ) : (
                <LockedChoice label="Blue ink only" />
              )}
            </View>
            <View className="flex-1 gap-1">
              <Overline>Sides</Overline>
              <Segmented
                label="Sides"
                options={[
                  { value: "one", label: "One" },
                  { value: "two", label: "Two", locked: true },
                ]}
                value="one"
                onChange={() => undefined}
              />
            </View>
          </View>
          <HelpLine fallback={fallback}>{planHelp(print)}</HelpLine>
          {onRetryPreview ? <PreviewNotPrepared onRetry={onRetryPreview} /> : null}
          {plansShort ? null : (
            <View className="gap-1">
              <Overline>Orientation</Overline>
              {orientationChoices}
            </View>
          )}
        </>
      ) : (
        <>
          <View className="gap-1">
            <Overline>Paper</Overline>
            <PaperChips
              options={choosesPrinter ? DOCUMENT_PAPERS : DOCUMENT_PAPERS.filter((option) => option.value !== "a3")}
              value={askA3 ? null : print.paper}
              onChange={(paper) => change({ paper })}
            />
          </View>
          <View className="flex-row gap-3">
            <View className="flex-[1.7] gap-1">
              <Overline>Colour</Overline>
              <Segmented
                label="Colour"
                compact
                options={
                  paperOriginal
                    ? [
                        { value: "all_bw" as ExpressColourMode, label: "B&W" },
                        { value: "auto" as ExpressColourMode, label: "Colour" },
                      ]
                    : COLOUR_MODE_OPTIONS
                }
                value={print.colourMode === "choose" && paperOriginal ? "auto" : print.colourMode}
                onChange={setColourMode}
              />
            </View>
            <View className="flex-1 gap-1">
              <Overline>Sides</Overline>
              <Segmented
                label="Sides"
                options={[
                  { value: "one", label: "One" },
                  { value: "two", label: "Two" },
                ]}
                value={print.sides}
                onChange={(sides) => change({ sides })}
              />
            </View>
          </View>
          {fallback || !multiPageDoc ? <HelpLine fallback={fallback}>{colourHelp(print, views)}</HelpLine> : null}
          {onRetryPreview ? <PreviewNotPrepared onRetry={onRetryPreview} /> : null}
          {multiPageDoc ? (
            <ColourPages
              file={file}
              print={print}
              checking={!onRetryPreview}
              views={views}
              lightMaxBps={lightMaxBps}
              allBwPrice={allBwPrice}
              thumbFor={thumbs.thumbFor}
              onThumbError={thumbs.markUnrenderable}
              windowEnd={thumbWindow}
              onExtendWindow={extendThumbWindow}
              onOpenPage={(page) => (onOpenPage ? onOpenPage(page) : onExpand())}
            />
          ) : null}
          {short ? null : (
            <View className="gap-1">
              <Overline>Orientation</Overline>
              {orientationChoices}
            </View>
          )}
        </>
      )}
      {short || (plans && plansShort) ? (
        // A short phone keeps one screen: orientation and layout open as bottom panels.
        <View className="flex-row gap-2">
          <PanelButton label="Orientation" value={orientationLabel(print.orientation)} onPress={() => setPanel("orientation")} />
          <PanelButton label="Layout" value={previewLayoutLabel(print.layout)} onPress={() => setPanel("layout")} />
        </View>
      ) : (
        <View className="gap-1">
          <Overline>Layout</Overline>
          {layoutChoices}
        </View>
      )}
      <PagesCopiesNote file={file} print={print} paperOriginal={paperOriginal} />
      <Sheet
        open={panel === "orientation"}
        onClose={() => setPanel(null)}
        title="Orientation"
        subtitle={orientationLocked ? "Auto follows each page of the file. Plans print Auto for now." : "Auto follows each page of the file."}
      >
        <View className="gap-3 px-4 pb-2 pt-4">
          {orientationChoices}
          <SecondaryButton label="Done" onPress={() => setPanel(null)} />
        </View>
      </Sheet>
      <Sheet open={panel === "size"} onClose={() => setPanel(null)} title="Size" subtitle="Each shop prices sizes.">
        <View className="gap-3 px-4 pb-2 pt-4">
          {sizeChoices}
          <SecondaryButton label="Done" onPress={() => setPanel(null)} />
        </View>
      </Sheet>
      <Sheet open={panel === "layout"} onClose={() => setPanel(null)} title="Layout">
        <View className="gap-3 px-4 pb-2 pt-4">
          {layoutChoices}
          <SecondaryButton label="Done" onPress={() => setPanel(null)} />
        </View>
      </Sheet>
    </View>
  );
}
