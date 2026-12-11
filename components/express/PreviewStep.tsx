import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileStack,
  LayoutTemplate,
  MessageSquareText,
  Minus,
  Palette,
  Plus,
  RectangleVertical,
  TriangleAlert,
} from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";

import { A3PaperAsk } from "@/components/express/A3PaperAsk";
import { ColourPages } from "@/components/express/ColourPages";
import { ChoiceChips, ExpressRow } from "@/components/express/ExpressChrome";
import { FileViewer } from "@/components/express/FileViewer";
import { PreviewSettings } from "@/components/express/PreviewSettings";
import { PaperSheet } from "@/components/express/PaperSheet";
import { CheckboxRow } from "@/components/form/CheckboxRow";
import { TextField } from "@/components/form/TextField";
import { useArtworkImage } from "@/hooks/useArtworkImage";
import { useThemeColors } from "@/hooks/useTheme";
import { formatPhp, type StoredFile } from "@/lib/api";
import { pageRangeError } from "@/lib/documentPages";
import {
  canTickLooksRight,
  choicesKey,
  EXPRESS_MAX_COPIES,
  EXPRESS_NOTE_MAX,
  filePageCount,
  filePaperName,
  LAYOUT_OPTIONS,
  looksRightHolds,
  needsA3Choice,
  openWarnings,
  PAPER_OPTIONS,
  printedPages,
  printSummary,
  type ExpressLayout,
  type ExpressPrint,
} from "@/lib/express";
import {
  geometryKey,
  LIGHT_MAX_BPS_DEFAULT,
  pageViews,
  PLAN_TYPES,
  readyPages,
  type PageView,
} from "@/lib/expressPreview";
import { a3PaperVariants } from "@/lib/expressA3";
import { pinPesos } from "@/lib/printerMap";
import { usesShopPrices } from "@/lib/whoPrints";
import { liveGeneration } from "@/lib/live";
import { cancelFromPriceReads, expressChoices, fromKey, previewFor, previewsSettled, useExpress, type FromPrice } from "@/store/express";
import { usePlatformSettings } from "@/store/platformSettings";

type RowKey = "pages" | "paper" | "printAs" | "layout" | "note";

function fileSizeOf(file: StoredFile) {
  const { widthMilli, heightMilli } = file.detected ?? {};
  return widthMilli && heightMilli ? { widthMilli, heightMilli } : null;
}

function FileCard({ file, print, index, count }: { file: StoredFile; print: ExpressPrint; index: number; count: number }) {
  const colors = useThemeColors();
  const sample = useExpress((state) => state.sample);
  const image = useArtworkImage(sample ? null : file.fileId, file);
  const pages = filePageCount(file);
  const paper = filePaperName(file.detected);
  const files = useExpress((state) => state.files);
  const show = (offset: number) => {
    const next = files[(index + offset + count) % count];
    if (next) useExpress.getState().showFile(next.fileId);
  };
  return (
    <View className="gg-card-flush flex-row items-center gap-4 p-3">
      <PaperSheet
        paper={print.paper}
        layout={print.layout}
        colour={print.colour}
        sides={print.sides}
        uri={image.uri}
        fileSize={fileSizeOf(file)}
        height={112}
      />
      <View className="min-w-0 flex-1 gap-1">
        <Text className="text-body font-medium text-text-primary" numberOfLines={2}>
          {file.originalFilename}
        </Text>
        <Text className="text-caption text-text-muted" numberOfLines={1}>
          {[pages ? `${pages} ${pages === 1 ? "page" : "pages"}` : null, paper].filter(Boolean).join(" · ")}
        </Text>
        <Pressable
          onPress={() => void image.openFile()}
          accessibilityRole="link"
          accessibilityLabel={`View all pages of ${file.originalFilename}`}
          className="min-h-11 justify-center self-start"
        >
          <Text className="text-body font-medium text-text-primary underline">
            {image.opening ? "Opening…" : "View all pages"}
          </Text>
        </Pressable>
        {count > 1 ? (
          <View className="flex-row items-center gap-1">
            <Pressable onPress={() => show(-1)} accessibilityRole="button" accessibilityLabel="Previous file" className="gg-touch items-center justify-center">
              <ChevronLeft size={18} color={colors.textPrimary} strokeWidth={2} aria-hidden />
            </Pressable>
            <Text className="text-caption text-text-secondary">
              File {index + 1} of {count}
            </Text>
            <Pressable onPress={() => show(1)} accessibilityRole="button" accessibilityLabel="Next file" className="gg-touch items-center justify-center">
              <ChevronRight size={18} color={colors.textPrimary} strokeWidth={2} aria-hidden />
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Warnings({ file, print }: { file: StoredFile; print: ExpressPrint }) {
  const colors = useThemeColors();
  const warnings = openWarnings(file, print);
  if (!warnings.length) return null;
  return (
    <View className="gap-2">
      {warnings.map((warning) => (
        <View key={warning.code} className="flex-row items-center gap-2 rounded-field border border-outline bg-surface py-1 pl-3 pr-1" accessibilityRole="alert">
          <TriangleAlert size={16} color={colors.warning} strokeWidth={2} aria-hidden />
          <Text className="min-w-0 flex-1 text-caption text-text-primary" numberOfLines={2}>
            {warning.message}
          </Text>
          {warning.fix ? (
            <Pressable
              onPress={() => useExpress.getState().changePrint(file.fileId, warning.fix!.change)}
              accessibilityRole="button"
              className="min-h-11 justify-center rounded-field bg-accent px-3"
            >
              <Text className="text-caption font-bold text-accent-on">{warning.fix.label}</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => useExpress.getState().acceptWarning(file.fileId, warning.code)}
            accessibilityRole="button"
            accessibilityLabel={`Keep it: ${warning.message}`}
            className="min-h-11 justify-center px-2"
          >
            <Text className="text-caption font-medium text-text-secondary">Keep</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

function LayoutChoices({ file, print }: { file: StoredFile; print: ExpressPrint }) {
  const sample = useExpress((state) => state.sample);
  const image = useArtworkImage(sample ? null : file.fileId, file);
  return (
    <View className="flex-row gap-2" accessibilityRole="radiogroup" accessibilityLabel="Layout">
      {LAYOUT_OPTIONS.map((option) => {
        const selected = option.value === print.layout;
        return (
          <Pressable
            key={option.value}
            onPress={() => useExpress.getState().changePrint(file.fileId, { layout: option.value as ExpressLayout })}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
            className={
              selected
                ? "flex-1 items-center gap-1.5 rounded-field border-2 border-accent bg-surface-high py-2"
                : "flex-1 items-center gap-1.5 rounded-field border-2 border-outline bg-surface py-2"
            }
          >
            <PaperSheet
              paper={print.paper}
              layout={option.value}
              colour={print.colour}
              sides="one"
              uri={image.uri}
              fileSize={fileSizeOf(file)}
              height={52}
            />
            <Text className="px-1 text-center text-caption text-text-primary" numberOfLines={2}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function PagesChoice({ file, print }: { file: StoredFile; print: ExpressPrint }) {
  const total = filePageCount(file) ?? 1;
  const [draft, setDraft] = useState(print.pageRange ?? "");
  const [ranged, setRanged] = useState(print.pageRange != null);
  const error = ranged ? pageRangeError(draft, total) : null;
  return (
    <View className="gap-2">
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
    </View>
  );
}

function CopiesStepper({ fileId, copies }: { fileId: string; copies: number }) {
  const colors = useThemeColors();
  const set = (next: number) =>
    useExpress.getState().changePrint(fileId, { copies: Math.min(EXPRESS_MAX_COPIES, Math.max(1, next)) });
  return (
    <View className="flex-row items-center" accessibilityRole="adjustable" accessibilityLabel={`Copies, ${copies}`}>
      <Pressable
        onPress={() => set(copies - 1)}
        disabled={copies <= 1}
        accessibilityRole="button"
        accessibilityLabel="One copy fewer"
        className={copies <= 1 ? "gg-touch gg-disabled items-center justify-center" : "gg-touch items-center justify-center"}
      >
        <Minus size={18} color={colors.textPrimary} strokeWidth={2} aria-hidden />
      </Pressable>
      <Text className="min-w-8 text-center text-body-lg font-bold text-text-primary">{copies}</Text>
      <Pressable
        onPress={() => set(copies + 1)}
        disabled={copies >= EXPRESS_MAX_COPIES}
        accessibilityRole="button"
        accessibilityLabel="One copy more"
        className="gg-touch items-center justify-center"
      >
        <Plus size={18} color={colors.textPrimary} strokeWidth={2} aria-hidden />
      </Pressable>
    </View>
  );
}

/**
 * Step two, released form: how each file prints, one accordion row open at a
 * time, with the whole-file colour switch. Kept for group files and for an
 * API without the per-page contract.
 */
function ClassicPreview() {
  const files = useExpress((state) => state.files);
  const prints = useExpress((state) => state.prints);
  const activeFileId = useExpress((state) => state.activeFileId);
  // A3 is offered only where the client can then choose each shop's price.
  const choosesPrinter = useExpress((state) => state.whoPrints !== "off");
  const offersA3 = useExpress((state) => !state.group && !state.sample && state.whoPrints !== "off");
  const [open, setOpen] = useState<RowKey | null>(null);
  const index = Math.max(0, files.findIndex((row) => row.fileId === activeFileId));
  const file = files[index];
  const print = prints.find((row) => row.fileId === file?.fileId);
  if (!file || !print) return null;
  const total = filePageCount(file);
  const summary = printSummary(print, total);
  const askA3 = needsA3Choice(file, print, offersA3);
  const toggle = (key: RowKey) => setOpen((current) => (current === key ? null : key));
  const change = (next: Partial<ExpressPrint>) => useExpress.getState().changePrint(file.fileId, next);

  return (
    <View className="gap-3">
      <FileCard file={file} print={print} index={index} count={files.length} />
      {askA3 ? (
        <View className="rounded-card bg-surface-variant p-3">
          <A3PaperAsk file={file} print={print} a3Price={undefined} a4Price={undefined} surface="variant" />
        </View>
      ) : (
        <Warnings file={file} print={print} />
      )}
      <View className="gg-card-flush">
        <ExpressRow icon={FileStack} title="Pages" value={summary.pages} open={open === "pages"} onToggle={() => toggle("pages")} divided={false}>
          <PagesChoice key={file.fileId} file={file} print={print} />
        </ExpressRow>
        <ExpressRow icon={RectangleVertical} title="Paper" value={askA3 ? "Choose" : summary.paper} open={open === "paper"} onToggle={() => toggle("paper")}>
          <View className="gap-2">
            <ChoiceChips
              label="Paper"
              options={choosesPrinter ? PAPER_OPTIONS : PAPER_OPTIONS.filter((option) => option.value !== "a3")}
              value={print.paper}
              onChange={(paper) => change({ paper })}
            />
            {print.paper === "a3" ? (
              <Text className="text-caption text-text-secondary">
                Each shop sets its own A3 price. You pay once the shop accepts.
              </Text>
            ) : null}
          </View>
        </ExpressRow>
        <ExpressRow icon={Palette} title="Print as" value={summary.printAs} open={open === "printAs"} onToggle={() => toggle("printAs")}>
          <View className="gap-2">
            <ChoiceChips
              label="Colour"
              options={[
                { value: "bw", label: "B&W" },
                { value: "colour", label: "Colour" },
              ]}
              value={print.colour}
              onChange={(colour) => change({ colour })}
            />
            <ChoiceChips
              label="Sides"
              options={[
                { value: "one", label: "One side" },
                { value: "two", label: "Two sides" },
              ]}
              value={print.sides}
              onChange={(sides) => change({ sides })}
            />
          </View>
        </ExpressRow>
        <ExpressRow icon={LayoutTemplate} title="Layout" value={summary.layout} open={open === "layout"} onToggle={() => toggle("layout")}>
          <LayoutChoices file={file} print={print} />
        </ExpressRow>
        <ExpressRow icon={MessageSquareText} title="Note" value={summary.note} open={open === "note"} onToggle={() => toggle("note")}>
          <TextField
            value={print.note}
            onChangeText={(note) => change({ note: note.slice(0, EXPRESS_NOTE_MAX) })}
            placeholder="For the shop, e.g. keep each copy together"
            accessibilityLabel="Note for the shop"
            maxLength={EXPRESS_NOTE_MAX}
          />
        </ExpressRow>
        <ExpressRow
          icon={Copy}
          title="Copies"
          value=""
          trailing={<CopiesStepper fileId={file.fileId} copies={print.copies} />}
        />
      </View>
    </View>
  );
}

/** How long the settings rest before the "from" prices for other choices are read. */
const FROM_SETTLE_MS = 600;

/**
 * Every printed page's colour for this print, or null while GRIDGO measures:
 * the exact result, else the last one with the same page geometry (the
 * colour mode does not change what was measured). The guide's sample has no
 * server, so its pages read as B&W.
 */
function usePageViews(file: StoredFile | undefined, print: ExpressPrint | undefined): PageView[] | null {
  const previews = useExpress((state) => state.previews);
  const measures = useExpress((state) => state.measures);
  const sample = useExpress((state) => state.sample);
  const lightMaxBps = usePlatformSettings((state) => state.settings?.expressLightColourMaxBps) ?? LIGHT_MAX_BPS_DEFAULT;
  if (!file || !print) return null;
  const pages =
    readyPages(previewFor({ previews }, print)) ??
    measures[geometryKey(print)] ??
    (sample ? Array.from({ length: filePageCount(file) ?? 1 }, (_, index) => ({ page: index + 1, strongColourBps: 0 })) : null);
  return pages ? pageViews(pages, print, lightMaxBps) : null;
}

/** The variants whose "from" totals the screen shows beside the current one. */
function priceVariants(prints: ExpressPrint[], fileId: string, askA3 = false) {
  const swap = (change: Partial<ExpressPrint>) => prints.map((row) => (row.fileId === fileId ? { ...row, ...change } : row));
  const print = prints.find((row) => row.fileId === fileId);
  if (!print) return { allBw: null, auto: null, plans: null, a3: null as { a3: ExpressPrint[]; a4: ExpressPrint[] } | null };
  if (print.product === "plans") {
    return {
      allBw: null,
      auto: null,
      plans: Object.fromEntries(
        PLAN_TYPES.map((type) => [type.value, swap({ planType: type.value, ...(type.value !== "whiteprint" ? { planColour: "bw" as const } : {}) })]),
      ) as Record<ExpressPrint["planType"], ExpressPrint[]>,
      a3: null,
    };
  }
  return {
    allBw: print.colourMode === "all_bw" ? null : swap({ colourMode: "all_bw" }),
    auto: print.colourMode === "choose" ? swap({ colourMode: "auto", colourPages: "" }) : null,
    plans: null,
    a3: askA3 ? a3PaperVariants(prints, fileId) : null,
  };
}

/**
 * Step two (gridgo-client#480, report CEB14BA0): one screen. The settings
 * view — file card, Documents or Plans, paper, colour and sides, orientation,
 * layout, pages · copies · note — or, for a longer document, colour on every
 * page. The expand mark opens the full-screen viewer.
 */
export function PreviewStep({ focused = true }: { focused?: boolean }) {
  const printVersion = useExpress((state) => state.printVersion);
  if (printVersion !== 2) return <ClassicPreview />;
  return <OneScreenPreview focused={focused} />;
}

function OneScreenPreview({ focused }: { focused: boolean }) {
  const files = useExpress((state) => state.files);
  const prints = useExpress((state) => state.prints);
  const activeFileId = useExpress((state) => state.activeFileId);
  const view = useExpress((state) => state.previewView);
  const previews = useExpress((state) => state.previews);
  const previewError = useExpress((state) => state.previewError);
  const place = useExpress((state) => state.place);
  const fulfilment = useExpress((state) => state.fulfilment);
  const fromPrices = useExpress((state) => state.fromPrices);
  const sample = useExpress((state) => state.sample);
  const offersA3 = useExpress((state) => !state.group && !state.sample && state.whoPrints !== "off");
  const lightMaxBps = usePlatformSettings((state) => state.settings?.expressLightColourMaxBps) ?? LIGHT_MAX_BPS_DEFAULT;
  const { width } = useWindowDimensions();
  const [viewer, setViewer] = useState<{ index: number } | null>(null);
  const index = Math.max(0, files.findIndex((row) => row.fileId === activeFileId));
  const file = files[index];
  const print = prints.find((row) => row.fileId === file?.fileId);
  const askA3 = file != null && print != null && needsA3Choice(file, print, offersA3);
  const views = usePageViews(file, print);

  // Compare alternatives once the active print is prepared. Otherwise this
  // effect starts a second poll for the same pages and competes with the map.
  const prepared = previewsSettled({ previews, printVersion: 2 }, prints);
  useEffect(() => {
    if (!focused || !file || !prepared) return;
    const owner = liveGeneration();
    const timer = setTimeout(() => {
      const store = useExpress.getState();
      if (owner !== liveGeneration() || store.prints !== prints || store.activeFileId !== activeFileId) return;
      const variants = priceVariants(prints, file.fileId, askA3);
      void store.loadFromPrice(prints);
      if (variants.allBw) void store.loadFromPrice(variants.allBw);
      if (variants.auto) void store.loadFromPrice(variants.auto);
      if (variants.a3) {
        void store.loadFromPrice(variants.a3.a4);
        void store.loadFromPrice(variants.a3.a3);
      }
      for (const rows of Object.values(variants.plans ?? {})) void store.loadFromPrice(rows);
    }, FROM_SETTLE_MS);
    return () => {
      clearTimeout(timer);
      cancelFromPriceReads();
    };
  }, [focused, prepared, prints, file, activeFileId, place, fulfilment, askA3]);

  if (!file || !print) return null;
  const variants = priceVariants(prints, file.fileId, askA3);
  const where = { place, fulfilment };
  const planPrices = Object.fromEntries(
    PLAN_TYPES.map((type) => [type.value, variants.plans ? fromPrices[fromKey(variants.plans[type.value], where)] : undefined]),
  ) as Record<ExpressPrint["planType"], FromPrice | undefined>;
  const a3Prices = variants.a3
    ? { a3: fromPrices[fromKey(variants.a3.a3, where)], a4: fromPrices[fromKey(variants.a3.a4, where)] }
    : null;
  const result = previewFor({ previews }, print);
  const contentWidth = Math.min(width, 640) - 32;
  const pagesView = view === "pages" && print.product === "documents";
  const fallback = result?.status === "failed" && result.fallback ? PREVIEW_FALLBACK : null;

  return (
    <View className="gap-3">
      {pagesView ? (
        <ColourPages
          file={file}
          print={print}
          views={views}
          lightMaxBps={lightMaxBps}
          allBwPrice={variants.allBw ? fromPrices[fromKey(variants.allBw, where)] : fromPrices[fromKey(prints, where)]}
          a3Prices={a3Prices}
          width={contentWidth}
          onOpenPage={(page) => setViewer({ index: Math.max(0, views?.findIndex((row) => row.page === page) ?? 0) })}
        />
      ) : (
        <PreviewSettings
          file={file}
          print={print}
          index={index}
          count={files.length}
          views={views}
          planPrices={planPrices}
          a3Prices={a3Prices}
          fallback={fallback}
          onExpand={() => setViewer({ index: 0 })}
        />
      )}
      {pagesView && fallback ? (
        <Text className="text-caption font-medium text-text-primary" accessibilityRole="alert">
          {fallback}
        </Text>
      ) : null}
      {previewError ? (
        <View className="flex-row items-center gap-2">
          <Text className="min-w-0 flex-1 text-caption text-error" accessibilityRole="alert">
            {previewError}
          </Text>
          <Pressable onPress={() => void useExpress.getState().preparePreview()} accessibilityRole="button" className="min-h-11 justify-center px-2">
            <Text className="text-caption font-bold text-text-primary underline">Try again</Text>
          </Pressable>
        </View>
      ) : null}
      <FileViewer
        open={viewer != null}
        onClose={() => setViewer(null)}
        file={file}
        print={print}
        views={views}
        prepared={result}
        sample={sample}
        startIndex={viewer?.index ?? 0}
      />
    </View>
  );
}

/** Printed pages across every file, for the footer while there is no price yet. */
function pagesLine(files: StoredFile[], prints: ExpressPrint[]): string {
  const count = prints.reduce((sum, print) => {
    const file = files.find((row) => row.fileId === print.fileId);
    const total = file ? filePageCount(file) : null;
    return sum + (total ? printedPages(total, print) : 0);
  }, 0);
  return `${count} ${count === 1 ? "page" : "pages"}`;
}

type FooterProps = {
  onContinue: () => void;
  /** A group member saves instead of choosing a printer. */
  continueLabel?: string | null;
  /** Said where the price would be, when nothing is priced on this screen. */
  priceNote?: string | null;
  busy?: boolean;
  error?: string | null;
};

/** What a file GRIDGO could not prepare page by page prints from instead. */
const PREVIEW_FALLBACK = "GRIDGO could not prepare it page by page. It prints from your original file.";

export function PreviewFooter(props: FooterProps) {
  const printVersion = useExpress((state) => state.printVersion);
  const group = useExpress((state) => state.group);
  return printVersion === 2 && !group ? <OneScreenFooter onContinue={props.onContinue} /> : <ClassicFooter {...props} />;
}

/**
 * The one-screen Preview's bottom bar. On the settings: "Looks right" with
 * what happens next, the pages and where the price comes from, and "Choose
 * who prints it". On every page's colour: "Find a shop" with the cheapest
 * near-you total for exactly these pages.
 */
function OneScreenFooter({ onContinue }: { onContinue: () => void }) {
  const colors = useThemeColors();
  const files = useExpress((state) => state.files);
  const prints = useExpress((state) => state.prints);
  const tickedKey = useExpress((state) => state.tickedKey);
  const view = useExpress((state) => state.previewView);
  const activeFileId = useExpress((state) => state.activeFileId);
  const fromPrices = useExpress((state) => state.fromPrices);
  const place = useExpress((state) => state.place);
  const fulfilment = useExpress((state) => state.fulfilment);
  const choosesPrinter = useExpress((state) => state.whoPrints !== "off");
  const offersA3 = useExpress((state) => !state.group && !state.sample && state.whoPrints !== "off");
  const ticked = looksRightHolds(tickedKey, { prints });
  const a3Pending = offersA3 && prints.some((print) => {
    const file = files.find((row) => row.fileId === print.fileId);
    return file != null && needsA3Choice(file, print, true);
  });
  const tickable = canTickLooksRight(files, prints, offersA3);
  const active = prints.find((row) => row.fileId === activeFileId) ?? prints[0];
  const plans = prints.some((print) => print.product === "plans");
  const where = { place, fulfilment };
  const [nudged, setNudged] = useState(false);

  if (view === "pages" && active?.product === "documents") {
    const now = fromPrices[fromKey(prints, where)];
    const before = active.colourMode === "choose" ? fromPrices[fromKey(prints.map((row) => (row.fileId === active.fileId ? { ...row, colourMode: "auto" as const, colourPages: "" } : row)), where)] : undefined;
    const nowMinor = now?.status === "ready" ? now.minor : null;
    const beforeMinor = before?.status === "ready" ? before.minor : null;
    const line =
      nowMinor == null
        ? now?.status === "loading" || !now
          ? "Finding prices near you…"
          : "Each shop prices it"
        : beforeMinor != null && beforeMinor !== nowMinor
          ? `From ${pinPesos(nowMinor)} near you · was ${pinPesos(beforeMinor)}`
          : `From ${pinPesos(nowMinor)} at shops near you`;
    return (
      <View className="border-t border-outline-subtle bg-surface px-4 pb-2 pt-2">
        <Pressable
          onPress={() => {
            if (!tickable) {
              useExpress.getState().setPreviewView("settings");
              return;
            }
            useExpress.getState().setTicked(true);
            onContinue();
          }}
          accessibilityRole="button"
          accessibilityLabel={`Find a shop. ${line}`}
          className="gg-btn-primary h-auto min-h-[60px] flex-col gap-0.5 py-2"
        >
          <Text className="text-body-lg font-bold text-action-yellow-on">Find a shop</Text>
          <Text className="text-body text-action-yellow-on">{line}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="gap-2 border-t border-outline-subtle bg-surface px-4 pb-2 pt-2">
      <View className="flex-row items-center gap-3">
        <Pressable
          onPress={() => useExpress.getState().setTicked(!ticked)}
          disabled={!tickable}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: ticked, disabled: !tickable }}
          accessibilityLabel="Looks right"
          className={tickable ? "min-h-11 min-w-0 flex-1 flex-row items-center gap-3" : "gg-disabled min-h-11 min-w-0 flex-1 flex-row items-center gap-3"}
        >
          <View
            className={
              ticked
                ? "h-7 w-7 items-center justify-center rounded-field bg-action-yellow"
                : "h-7 w-7 items-center justify-center rounded-field border-2 border-outline bg-surface"
            }
          >
            {ticked ? <Check size={18} color={colors.actionYellowOn} strokeWidth={3} aria-hidden /> : null}
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-body-lg font-bold text-text-primary">Looks right</Text>
            <Text className="text-caption text-text-secondary" numberOfLines={1}>
              {tickable
                ? choosesPrinter
                  ? "Shops accept or decline in 60 s"
                  : "Your files print as set here"
                : a3Pending
                  ? "Choose A3 or A4 first"
                  : "Fix or keep the warning first"}
            </Text>
          </View>
        </Pressable>
        <View className="items-end">
          <Text className="text-caption text-text-secondary">{pagesLine(files, prints)}</Text>
          <Text className="text-caption text-text-secondary">{plans ? "Each shop prices it" : "Priced next"}</Text>
        </View>
      </View>
      <TickFirstHint shown={nudged && !ticked} tickable={tickable} a3Pending={a3Pending} />
      <Pressable
        // Still pressable before the tick, so a tap says why it waits (1210N).
        onPress={() => (ticked ? onContinue() : setNudged(true))}
        accessibilityRole="button"
        // Enabled to TalkBack and VoiceOver too: activating it says what is missing.
        accessibilityHint={ticked ? undefined : tickFirstLine(tickable, a3Pending)}
        className={waitingButton(ticked, false)}
      >
        <Text className={waitingLabel(ticked)}>{choosesPrinter ? "Choose who prints it" : "Continue to pay"}</Text>
      </Pressable>
    </View>
  );
}

/**
 * Before the tick the button still answers a tap (it says what is missing), so
 * it is drawn as a readable secondary button rather than a faded yellow one:
 * at 38% the label fell to about 2:1. Yellow, the screen's one primary, comes
 * with the tick. Only a send in flight is truly disabled.
 */
function waitingButton(ticked: boolean, busy: boolean): string {
  if (!ticked) return "gg-btn-secondary";
  return busy ? "gg-btn-primary gg-disabled" : "gg-btn-primary";
}

function waitingLabel(ticked: boolean): string {
  return ticked ? "text-button text-action-yellow-on" : "text-button text-text-primary";
}

const TICK_FIRST = "Tick Looks right first.";
const SETTLE_FIRST = "Fix or keep the warning, then tick Looks right.";
const A3_FIRST = "Choose A3 or A4, then tick Looks right.";

/** What the continue button waits on: the tick, the A3 paper choice, or a warning. */
function tickFirstLine(tickable: boolean, a3Pending = false): string {
  return tickable ? TICK_FIRST : a3Pending ? A3_FIRST : SETTLE_FIRST;
}

/** Said when the continue button is tapped before "Looks right" is ticked. */
function TickFirstHint({ shown, tickable, a3Pending = false }: { shown: boolean; tickable: boolean; a3Pending?: boolean }) {
  if (!shown) return null;
  return (
    // Primary ink, not the warning hue: amber on white is under 4.5:1 for a caption.
    <Text className="text-caption font-medium text-text-primary" accessibilityRole="alert">
      {tickFirstLine(tickable, a3Pending)}
    </Text>
  );
}

function ClassicFooter({
  onContinue,
  continueLabel = null,
  priceNote = null,
  busy = false,
  error = null,
}: {
  onContinue: () => void;
  /** A group member saves instead of choosing a printer. */
  continueLabel?: string | null;
  /** Said where the price would be, when nothing is priced on this screen. */
  priceNote?: string | null;
  busy?: boolean;
  error?: string | null;
}) {
  const files = useExpress((state) => state.files);
  const prints = useExpress((state) => state.prints);
  const tickedKey = useExpress((state) => state.tickedKey);
  const supplierId = useExpress((state) => state.supplierId);
  const fulfilment = useExpress((state) => state.fulfilment);
  const place = useExpress((state) => state.place);
  const draft = useExpress((state) => state.draft);
  const fareLimit = useExpress((state) => state.fareLimit);
  const shopsOnly = useExpress((state) => state.shopsOnly);
  const verifiedOnly = useExpress((state) => state.verifiedOnly);
  const links = useExpress((state) => state.links);
  const choosesPrinter = useExpress((state) => state.whoPrints !== "off");
  const offersA3 = useExpress((state) => !state.group && !state.sample && state.whoPrints !== "off");
  const shopPrices = usesShopPrices(prints);
  const key = choicesKey(expressChoices({ prints, supplierId, fulfilment, place, fareLimit, shopsOnly, verifiedOnly, links }));
  const ticked = looksRightHolds(tickedKey, { prints });
  const a3Pending = offersA3 && prints.some((print) => {
    const file = files.find((row) => row.fileId === print.fileId);
    return file != null && needsA3Choice(file, print, true);
  });
  const tickable = canTickLooksRight(files, prints, offersA3);
  const price = draft.status === "ready" && draft.key === key && !shopPrices ? draft.draft.quote.clientItemSubtotalMinor : null;
  const pricing = draft.status === "loading" || (draft.status === "ready" && draft.key !== key);
  const [nudged, setNudged] = useState(false);
  return (
    <View className="gap-2 border-t border-outline-subtle bg-surface px-4 pb-2 pt-2">
      <View className="flex-row items-center gap-3">
        <View className="min-w-0 flex-1">
          <CheckboxRow
            checked={ticked}
            onChange={(next) => useExpress.getState().setTicked(next)}
            disabled={!tickable}
            label="Looks right"
            hint={tickable ? undefined : a3Pending ? "Choose A3 or A4 first" : "Fix or keep the warning first"}
          />
        </View>
        <View className="items-end" accessible accessibilityLabel={price != null ? `Printing ${formatPhp(price)}` : pagesLine(files, prints)}>
          <Text className="text-caption text-text-muted">{pagesLine(files, prints)}</Text>
          {price != null || pricing ? (
            <Text className="text-body-lg font-bold text-text-primary">{price != null ? formatPhp(price) : "…"}</Text>
          ) : (
            // No shop or place yet: Pay picks both, and the price follows.
            <Text className="text-caption text-text-secondary">
              {priceNote ? priceNote : shopPrices ? "Each shop prices A3" : choosesPrinter ? "Priced next" : supplierId && place ? "No price yet" : "Priced on Pay"}
            </Text>
          )}
        </View>
      </View>
      {error ? (
        <Text className="text-caption text-error" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <TickFirstHint shown={nudged && !ticked} tickable={tickable} a3Pending={a3Pending} />
      <Pressable
        // Still pressable before the tick, so a tap says why it waits (1210N).
        onPress={() => (ticked ? onContinue() : setNudged(true))}
        disabled={busy}
        accessibilityRole="button"
        accessibilityState={{ disabled: busy }}
        accessibilityHint={ticked ? undefined : tickFirstLine(tickable, a3Pending)}
        className={waitingButton(ticked, busy)}
      >
        <Text className={waitingLabel(ticked)}>
          {continueLabel ?? (choosesPrinter ? "Choose who prints it" : "Continue to pay")}
        </Text>
      </Pressable>
    </View>
  );
}
