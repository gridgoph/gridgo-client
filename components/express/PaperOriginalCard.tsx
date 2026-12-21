import { ChevronRight, FileText, Info, Minus, Plus } from "lucide-react-native";
import { Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { useThemeColors } from "@/hooks/useTheme";
import {
  formatScheduledDay,
  originalSizeLabel,
  SCAN_COPY_MAX_SHEETS,
  SCAN_COPY_MIN_SHEETS,
  SCAN_COPY_SIZES,
  type PaperOriginal,
} from "@/lib/scanCopy";
import { useExpress } from "@/store/express";

/**
 * Files-step entry button ("I have a paper copy" with overlapping NEW tag)
 * shown under Paste a link when `settings.scanAndCopy.enabled` is true.
 */
export function PaperCopyEntryButton({
  onPress,
  disabled = false,
}: {
  onPress: () => void;
  disabled?: boolean;
}) {
  const colors = useThemeColors();
  return (
    <View className="pt-2">
      <Pressable
        testID="scan-copy-entry-button"
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel="I have a paper copy. New. Bring the original to the shop. We'll scan and copy it to scale."
        accessibilityState={{ disabled }}
        className={[
          "flex-row items-center gap-3 rounded-card border border-action-yellow bg-action-yellow-wash px-4 py-3.5",
          disabled ? "gg-disabled" : "",
        ].join(" ")}
      >
        <View className="h-10 w-10 items-center justify-center rounded-md bg-action-yellow">
          <FileText size={20} color={colors.actionYellowOn} strokeWidth={2} aria-hidden />
        </View>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="text-body-lg font-bold text-text-primary">I have a paper copy</Text>
          <Text className="text-caption text-text-secondary">
            Bring the original to the shop. We&apos;ll scan and copy it to scale.
          </Text>
        </View>
        <ChevronRight size={18} color={colors.textSecondary} strokeWidth={2} aria-hidden />
        <View
          pointerEvents="none"
          className="absolute right-3 rounded-pill bg-action-yellow px-2 py-0.5"
          style={{ top: -10 }}
        >
          <Text className="font-bold text-action-yellow-on" style={{ fontSize: 10, lineHeight: 14 }}>
            NEW
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

/**
 * Note above the Paper original card explaining that Express switches to
 * Drop-off (or keeps the chosen day from Plan it for later).
 */
export function DropOffSwitchNotice({ scheduledDate }: { scheduledDate: string | null }) {
  const colors = useThemeColors();
  return (
    <View
      testID="scan-copy-dropoff-notice"
      className="flex-row items-start gap-2.5 rounded-card border border-outline bg-surface px-3.5 py-3"
      accessibilityLiveRegion="polite"
    >
      <View className="pt-0.5">
        <Info size={16} color={colors.textSecondary} strokeWidth={2} aria-hidden />
      </View>
      {scheduledDate ? (
        <Text className="min-w-0 flex-1 text-caption text-text-secondary">
          <Text className="font-bold text-text-primary">Drop-off for {formatScheduledDay(scheduledDate)}. </Text>
          Bring your original to the shop; your chosen day stays the same.
        </Text>
      ) : (
        <Text className="min-w-0 flex-1 text-caption text-text-secondary">
          <Text className="font-bold text-text-primary">Switched from Express to Drop-off. </Text>
          The shop needs your original first, then it sets a same-day ready time.
        </Text>
      )}
    </View>
  );
}

/**
 * Paper original card on the Files step: size of original, sheets stepper,
 * Remove link, and helper note.
 */
export function PaperOriginalCard({ paperOriginal }: { paperOriginal: PaperOriginal }) {
  const colors = useThemeColors();
  const { size, sheets } = paperOriginal;
  return (
    <View
      testID="paper-original-card"
      className="gap-3.5 rounded-card border border-action-yellow bg-action-yellow-wash p-4"
    >
      <View className="flex-row items-center gap-3">
        <View className="h-10 w-10 items-center justify-center rounded-md bg-action-yellow">
          <FileText size={20} color={colors.actionYellowOn} strokeWidth={2} aria-hidden />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-body-lg font-bold text-text-primary">Paper original</Text>
          <Text className="text-caption text-text-secondary">You&apos;ll bring this to the shop</Text>
        </View>
        <Pressable
          testID="paper-original-remove"
          onPress={() => useExpress.getState().removePaperOriginal()}
          accessibilityRole="button"
          accessibilityLabel="Remove paper original"
          className="gg-touch justify-center px-1"
        >
          <Text className="text-body font-medium text-text-primary underline">Remove</Text>
        </Pressable>
      </View>

      <View className="gap-2">
        <Text className="text-caption font-medium text-text-secondary">Size of your original</Text>
        <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel="Size of your original">
          {SCAN_COPY_SIZES.map((option) => {
            const selected = option.value === size;
            return (
              <Pressable
                key={option.value}
                testID={`paper-size-${option.value}`}
                onPress={() => useExpress.getState().setPaperSize(option.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={option.label}
                className={
                  selected
                    ? "min-h-11 items-center justify-center rounded-pill border border-action-yellow bg-action-yellow px-4"
                    : "min-h-11 items-center justify-center rounded-pill border border-outline bg-surface px-4"
                }
              >
                <Text
                  className={
                    selected
                      ? "text-body font-bold text-action-yellow-on"
                      : "text-body font-medium text-text-primary"
                  }
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View className="flex-row items-center justify-between gap-3 rounded-field border border-outline bg-surface px-3.5 py-2.5">
        <View className="min-w-0 flex-1">
          <Text className="text-body font-bold text-text-primary">Sheets</Text>
          <Text className="text-caption text-text-muted">Pages in your original</Text>
        </View>
        <View
          className="flex-row items-center gap-2.5"
          accessibilityRole="adjustable"
          accessibilityLabel={`Sheets, ${sheets}`}
        >
          <Pressable
            testID="paper-sheets-minus"
            onPress={() => useExpress.getState().setPaperSheets(sheets - 1)}
            disabled={sheets <= SCAN_COPY_MIN_SHEETS}
            accessibilityRole="button"
            accessibilityLabel="One sheet fewer"
            className={
              sheets <= SCAN_COPY_MIN_SHEETS
                ? "gg-disabled h-11 w-11 items-center justify-center rounded-field border border-outline bg-surface-variant"
                : "h-11 w-11 items-center justify-center rounded-field border border-outline bg-surface-variant"
            }
          >
            <Minus size={18} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
          </Pressable>
          <Text testID="paper-sheets-count" className="min-w-7 text-center text-body-lg font-bold text-text-primary">
            {sheets}
          </Text>
          <Pressable
            testID="paper-sheets-plus"
            onPress={() => useExpress.getState().setPaperSheets(sheets + 1)}
            disabled={sheets >= SCAN_COPY_MAX_SHEETS}
            accessibilityRole="button"
            accessibilityLabel="One sheet more"
            className={
              sheets >= SCAN_COPY_MAX_SHEETS
                ? "gg-disabled h-11 w-11 items-center justify-center rounded-field border border-outline bg-surface-variant"
                : "h-11 w-11 items-center justify-center rounded-field border border-outline bg-surface-variant"
            }
          >
            <Plus size={18} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
          </Pressable>
        </View>
      </View>

      <Text className="text-caption text-text-muted">
        Copies, colour and print size are set on the next step, like any file.
      </Text>
    </View>
  );
}

/**
 * Paper card shown on the Preview step in place of a file thumbnail.
 * Pages equal sheets in the original; Preview's controls below stay unchanged.
 */
export function PaperOriginalPreviewCard({ paperOriginal }: { paperOriginal: PaperOriginal }) {
  const colors = useThemeColors();
  const sizeLabel = originalSizeLabel(paperOriginal.size);
  const sheetWord = paperOriginal.sheets === 1 ? "sheet" : "sheets";
  const pageWord = paperOriginal.sheets === 1 ? "page" : "pages";
  return (
    <View
      testID="paper-original-preview-card"
      className="flex-row items-center gap-3 rounded-card border border-action-yellow bg-action-yellow-wash px-3.5 py-3"
    >
      <View className="h-12 w-12 items-center justify-center rounded-md bg-action-yellow">
        <FileText size={22} color={colors.actionYellowOn} strokeWidth={2} aria-hidden />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-body-lg font-bold text-text-primary" numberOfLines={1}>
          Paper original · {sizeLabel}
        </Text>
        <Text className="text-body text-text-secondary" numberOfLines={2}>
          {paperOriginal.sheets} {sheetWord} ({paperOriginal.sheets} {pageWord}) · Drop off at shop
        </Text>
      </View>
    </View>
  );
}
