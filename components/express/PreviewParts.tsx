import { ChevronDown, ChevronLeft, ChevronRight, Info, Lock, Maximize2, TriangleAlert } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { A3PaperAsk } from "@/components/express/A3PaperAsk";
import { PaperSheet } from "@/components/express/PaperSheet";
import { useArtworkImage } from "@/hooks/useArtworkImage";
import { useThemeColors } from "@/hooks/useTheme";
import { fileViewer } from "@/constants/theme";
import type { StoredFile } from "@/lib/api";
import { filePageCount, filePaperName, filePlanName, needsA3Choice, openWarnings, PLAN_MM, type ExpressPrint } from "@/lib/express";
import { planInk, planPaperColour, printsLandscape } from "@/lib/expressPreview";
import { useExpress, type FromPrice } from "@/store/express";

export function fileSizeOf(file: StoredFile) {
  const { widthMilli, heightMilli } = file.detected ?? {};
  return widthMilli && heightMilli ? { widthMilli, heightMilli } : null;
}

/** "PAPER", "COLOUR": the small caps over each group, with an optional note on the right. */
export function Overline({ children, right }: { children: string; right?: string }) {
  return (
    <View className="flex-row items-end justify-between">
      <Text className="text-overline text-text-muted" accessibilityRole="header">
        {children.toUpperCase()}
      </Text>
      {right ? <Text className="text-caption text-text-muted">{right}</Text> : null}
    </View>
  );
}

export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  icon?: (color: string) => ReactNode;
  /** Shown but not choosable, with a lock (Plans' "Two"). */
  locked?: boolean;
};

/**
 * One pill track, one choice in ink: Documents or Plans, colour, sides and
 * orientation. Never yellow — yellow is the screen's one action.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  compact = false,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  compact?: boolean;
}) {
  const colors = useThemeColors();
  return (
    <View className="flex-row rounded-card bg-surface-variant p-0.5" accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option) => {
        const selected = option.value === value;
        const tint = selected ? colors.accentOn : option.locked ? colors.textMuted : colors.textSecondary;
        return (
          <Pressable
            key={option.value}
            onPress={() => !option.locked && onChange(option.value)}
            disabled={option.locked}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled: Boolean(option.locked) }}
            accessibilityLabel={option.locked ? `${option.label}, not available` : option.label}
            className={
              selected
                ? "min-h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-field bg-accent px-1"
                : "min-h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-field px-1"
            }
          >
            {option.locked ? <Lock size={13} color={tint} strokeWidth={2} aria-hidden /> : null}
            {option.icon ? option.icon(tint) : null}
            <Text
              className={
                selected
                  ? `${compact ? "text-body" : "text-button"} font-bold text-accent-on`
                  : `${compact ? "text-body" : "text-button"} font-medium ${option.locked ? "text-text-muted" : "text-text-secondary"}`
              }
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

/** A lock where a choice is fixed (Blue paper prints blue ink only). */
export function LockedChoice({ label }: { label: string }) {
  const colors = useThemeColors();
  return (
    <View
      className="min-h-12 flex-row items-center justify-center gap-1.5 rounded-card bg-surface-variant px-3"
      accessible
      accessibilityLabel={`${label}, fixed`}
    >
      <Lock size={14} color={colors.info} strokeWidth={2} aria-hidden />
      <Text className="text-button font-bold text-info">{label}</Text>
    </View>
  );
}

/**
 * The file's first page as it prints, with the yellow expand mark that opens
 * the full-screen viewer.
 */
export function ExpandableThumb({
  file,
  print,
  previewUri = null,
  previewCacheKey = null,
  onExpand,
  height = 54,
}: {
  file: StoredFile;
  print: ExpressPrint;
  /** Prepared page 1 image from `POST /express/preview`, preferred over the original upload preview. */
  previewUri?: string | null;
  /** Stable `expo-image` cache key matching page 1 in the thumbnail strip. */
  previewCacheKey?: string | null;
  onExpand: () => void;
  height?: number;
}) {
  const colors = useThemeColors();
  const sample = useExpress((state) => state.sample);
  const image = useArtworkImage(sample || previewUri ? null : file.fileId, file);
  const plans = print.product === "plans";
  const size = PLAN_MM[print.planSize];
  const blue = planPaperColour(print) === "blue";
  return (
    <Pressable
      onPress={onExpand}
      accessibilityRole="button"
      accessibilityLabel={`Open ${file.originalFilename} full screen`}
      className="pb-2 pr-2"
    >
      <PaperSheet
        paper={print.paper}
        layout={print.layout}
        colour={plans ? (planInk(print) === "colour" ? "colour" : "bw") : print.colourMode === "all_bw" ? "bw" : "colour"}
        sides={plans ? "one" : print.sides}
        uri={previewUri ?? image.uri}
        cacheKey={previewUri ? previewCacheKey : null}
        fileSize={fileSizeOf(file)}
        height={height}
        landscape={printsLandscape(print.orientation, fileSizeOf(file))}
        aspect={plans ? size.width / size.height : undefined}
        backdrop={blue ? fileViewer.bluePaper : undefined}
      />
      <View className="absolute bottom-0 right-0 h-7 w-7 items-center justify-center rounded-pill bg-action-yellow">
        <Maximize2 size={14} color={colors.actionYellowOn} strokeWidth={2.5} aria-hidden />
      </View>
    </Pressable>
  );
}

/**
 * The top card: thumbnail, name, pages and size, and the one thing to settle
 * before printing — the plan-size switch (Undo) or a paper warning (Keep).
 */
export function PreviewFileCard({
  file,
  print,
  index,
  count,
  a3Prices,
  pageOneUri = null,
  pageOneCacheKey = null,
  onExpand,
}: {
  file: StoredFile;
  print: ExpressPrint;
  index: number;
  count: number;
  a3Prices?: { a3: FromPrice | undefined; a4: FromPrice | undefined } | null;
  /** Real rendered page 1 from `POST /express/preview`, when available. */
  pageOneUri?: string | null;
  /** Stable `expo-image` cache key matching page 1 in the thumbnail strip. */
  pageOneCacheKey?: string | null;
  onExpand: () => void;
}) {
  const colors = useThemeColors();
  const files = useExpress((state) => state.files);
  const offersA3 = useExpress((state) => !state.group && !state.sample && state.whoPrints !== "off");
  const pages = filePageCount(file);
  const plans = print.product === "plans";
  // The file's own size, as on Documents; the chosen plan size is on Size below.
  const size = plans ? filePlanName(file.detected) : filePaperName(file.detected);
  const askA3 = needsA3Choice(file, print, offersA3);
  const warnings = openWarnings(file, print);
  const show = (offset: number) => {
    const next = files[(index + offset + count) % count];
    if (next) useExpress.getState().showFile(next.fileId);
  };
  return (
    <View className="rounded-card bg-surface-variant px-3 pt-2.5">
      <View className="flex-row items-center gap-3 pb-1.5">
        <ExpandableThumb file={file} print={print} previewUri={pageOneUri} previewCacheKey={pageOneCacheKey} onExpand={onExpand} />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="text-body-lg font-bold text-text-primary" numberOfLines={1}>
            {file.originalFilename}
          </Text>
          <Text className="text-body text-text-secondary" numberOfLines={1}>
            {[pages ? `${pages} ${pages === 1 ? "page" : "pages"}` : null, size].filter(Boolean).join(" · ")}
          </Text>
          {count > 1 ? (
            <View className="-ml-2 flex-row items-center">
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
      {/* An unanswered A3 question comes before any warning; otherwise an open warning holds "Looks right". */}
      {askA3 ? (
        <View className="border-t border-outline py-2.5">
          <A3PaperAsk file={file} print={print} a3Price={a3Prices?.a3} a4Price={a3Prices?.a4} surface="variant" />
        </View>
      ) : warnings[0] ? (
        <NoticeRow
          tone="warning"
          message={warnings[0].message}
          fix={warnings[0].fix ? { label: warnings[0].fix.label, onPress: () => useExpress.getState().changePrint(file.fileId, warnings[0].fix!.change) } : null}
          action={{ label: "Keep", onPress: () => useExpress.getState().acceptWarning(file.fileId, warnings[0].code) }}
        />
      ) : print.switchedToPlans && plans ? (
        <NoticeRow
          tone="info"
          message="Plan-size file, so we switched to Plans"
          action={{ label: "Undo", onPress: () => useExpress.getState().setProduct("documents") }}
        />
      ) : null}
    </View>
  );
}

function NoticeRow({
  tone,
  message,
  action,
  fix = null,
}: {
  tone: "info" | "warning";
  message: string;
  action: { label: string; onPress: () => void };
  fix?: { label: string; onPress: () => void } | null;
}) {
  const colors = useThemeColors();
  const Icon = tone === "info" ? Info : TriangleAlert;
  return (
    <View className="min-h-11 flex-row items-center gap-2 border-t border-outline py-0.5" accessibilityRole={tone === "warning" ? "alert" : undefined}>
      <Icon size={18} color={tone === "info" ? colors.info : colors.warning} strokeWidth={2} aria-hidden />
      <Text className="min-w-0 flex-1 text-body text-text-primary" numberOfLines={2}>
        {message}
      </Text>
      {fix ? (
        <Pressable onPress={fix.onPress} accessibilityRole="button" className="min-h-11 justify-center rounded-pill px-2">
          <Text className="text-body font-bold text-text-primary underline">{fix.label}</Text>
        </Pressable>
      ) : null}
      <Pressable
        onPress={action.onPress}
        accessibilityRole="button"
        accessibilityLabel={`${action.label}: ${message}`}
        className="min-h-11 justify-center rounded-pill border border-outline bg-canvas px-4"
      >
        <Text className="text-body font-bold text-text-primary">{action.label}</Text>
      </Pressable>
    </View>
  );
}

/** A setting shown as its value; tapping opens its bottom panel (short screens). */
export function PanelButton({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}. Change`}
      className="min-h-12 flex-1 flex-row items-center justify-between gap-1 rounded-card border border-outline bg-surface px-3"
    >
      <View className="min-w-0 flex-1">
        <Text className="text-overline text-text-muted">{label.toUpperCase()}</Text>
        <Text className="text-body font-medium text-text-primary" numberOfLines={1}>
          {value}
        </Text>
      </View>
      <ChevronDown size={16} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
    </Pressable>
  );
}
