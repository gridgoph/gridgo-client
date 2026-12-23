import { ChevronDown, Zap, type LucideIcon } from "lucide-react-native";
import { HeaderTitle } from "expo-router/react-navigation";
import { useState, type ReactNode } from "react";
import { Platform, StyleSheet, Text, useWindowDimensions, View, type TextStyle } from "react-native";
import { Pressable } from "@/components/Pressable";
import Animated, { FadeIn } from "react-native-reanimated";

import { PrintSticker } from "@/components/PrintSticker";
import { HeaderNotificationBell } from "@/components/HeaderNotificationBell";
import { PushedHeaderActions } from "@/components/PushedHeaderActions";
import { StepLabelMeasurer, useStepLabelFit } from "@/components/express/StepLabelFit";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { expressPillCompact, HEADER_TITLE_GAP, headerTitleScale, HEADER_TITLE_WRAP_SCALE } from "@/lib/headerTitle";
import { useThemeColors } from "@/hooks/useTheme";
import { useExpress, type ExpressStep } from "@/store/express";

/** The header's mark: this is Express, not a custom print. */
export function ExpressPill({ compact = false }: { compact?: boolean }) {
  const colors = useThemeColors();
  return (
    <View
      accessible
      accessibilityLabel="Express"
      className={compact ? "items-center justify-center rounded-pill bg-action-yellow px-2 py-1.5" : "flex-row items-center gap-1 rounded-pill bg-action-yellow px-2.5 py-1"}
    >
      <Zap size={compact ? 16 : 12} color={colors.actionYellowOn} fill={colors.actionYellowOn} strokeWidth={2} aria-hidden />
      {compact ? null : <Text className="text-caption font-bold text-action-yellow-on">EXPRESS</Text>}
    </View>
  );
}

/**
 * The header's mark when a paper original is added (Scan and copy):
 * white pill with dark bold text in dark mode, inverted monochrome ink pill in light mode.
 */
export function DropOffPill() {
  return (
    <View
      testID="dropoff-pill"
      accessible
      accessibilityLabel="Drop-off"
      className="flex-row items-center justify-center rounded-pill bg-accent px-2.5 py-1"
    >
      <Text className="text-caption font-bold text-accent-on">DROP-OFF</Text>
    </View>
  );
}

/**
 * The header title, whole beside the Express pill. The JS header (Android, web)
 * sizes a left-aligned title as if the right side were one 52pt button; the
 * pill and bell are three times that, so a long title ran under the pill at
 * 360 wide. The title keeps its face and colour and shrinks only as far as it
 * must (`headerTitleScale`); past that it ends in an ellipsis as before.
 */
export function ExpressHeaderTitle({ children, style, tintColor, onLayout, allowFontScaling, wrap = false }: Parameters<typeof HeaderTitle>[0] & {
  /** Two lines rather than a title cut short, for a title that is a whole question. */
  wrap?: boolean;
}) {
  const [room, setRoom] = useState(0);
  const [natural, setNatural] = useState(0);
  const base = StyleSheet.flatten(style as TextStyle | undefined)?.fontSize ?? (Platform.OS === "android" ? 20 : 18);
  const scale = headerTitleScale(room, natural);
  const twoLines = wrap && scale < HEADER_TITLE_WRAP_SCALE;
  return (
    <View
      style={{ flex: 1, justifyContent: "center", paddingEnd: HEADER_TITLE_GAP }}
      onLayout={(event) => setRoom(Math.floor(event.nativeEvent.layout.width))}
    >
      <HeaderTitle tintColor={tintColor} allowFontScaling={allowFontScaling} onLayout={onLayout} numberOfLines={wrap ? 2 : 1}
        adjustsFontSizeToFit={!wrap} minimumFontScale={0.8}
        style={[style, twoLines ? { fontSize: base * HEADER_TITLE_WRAP_SCALE } : scale < 1 ? { fontSize: base * scale } : null]}>
        {children}
      </HeaderTitle>
      {/*
        Unconstrained copy, never seen: its width is what the title needs at
        full size. The zero-size clip keeps its wide box out of the page width,
        or a phone browser zooms the whole page out to fit it.
      */}
      <View pointerEvents="none" aria-hidden style={{ position: "absolute", left: 0, top: 0, width: 0, height: 0, overflow: "hidden" }}>
        <View style={{ position: "absolute", left: 0, top: 0, width: 2000, opacity: 0, alignItems: "flex-start" }}>
          <HeaderTitle
            tintColor={tintColor}
            allowFontScaling={allowFontScaling}
            style={style}
            onLayout={(event) => setNatural(Math.ceil(event.nativeEvent.layout.width))}
          >
            {children}
          </HeaderTitle>
        </View>
      </View>
    </View>
  );
}

/**
 * iPhone: the pill and the bell as two bar items, not one.
 *
 * UIKit gives a custom right view one bar button, and on iOS 26 that button
 * sits in a Liquid Glass capsule — so the yellow pill and the bell were
 * drawn together inside one grey bubble, the pill pressed against the
 * capsule's edge: the odd-looking Express header. Split, the pill stands on
 * the bar by itself (`hidesSharedBackground`, a flat label, never a button)
 * and the bell keeps the same glass button it has on every other pushed
 * iPhone screen. Before iOS 26 the two are plain items with UIKit's own gap.
 * Listed left to right; expo-router reverses them for UIKit.
 */
export function expressHeaderRightItemsIOS() {
  return [
    { type: "custom" as const, element: <ExpressHeaderPill />, hidesSharedBackground: true },
    { type: "custom" as const, element: <HeaderNotificationBell /> },
  ];
}

/**
 * Every Express route's header: the pill and bell on the right at their own
 * width, and on the JS header a title that takes the rest (`ExpressHeaderTitle`).
 * iOS keeps its native bar, which truncates rather than overlaps, and draws
 * the pill and bell as separate bar items (`expressHeaderRightItemsIOS`).
 */
export const expressHeaderOptions = {
  headerRight: ExpressHeaderActions,
  ...(Platform.OS === "ios"
    ? { unstable_headerRightItems: expressHeaderRightItemsIOS }
    : {
        headerTitle: ExpressHeaderTitle,
        headerTitleContainerStyle: { flexGrow: 1, flexShrink: 1 },
        headerRightContainerStyle: { flexGrow: 0, flexBasis: "auto" as const },
      }),
};

/**
 * The header's pill. At large text the word EXPRESS took most of the header:
 * "On my way" read "On …" at 2.0 (dev-androidfixes-extras-20261218, item 3).
 * The yellow bolt alone still says Express, aloud as well.
 */
export function ExpressHeaderPill() {
  const { fontScale } = useWindowDimensions();
  const isPaperOriginal = useExpress((state) => state.paperOriginal != null);
  if (isPaperOriginal) return <DropOffPill />;
  return <ExpressPill compact={expressPillCompact(fontScale)} />;
}

/**
 * The Express header's right side: the pill, then the bell every pushed
 * screen carries (#230) — and on Android the theme switch beside it.
 */
export function ExpressHeaderActions() {
  // No hooks here: the stack calls headerRight inline, so a hook would join the header's own
  // and break it when a screen swaps header options. The pill is its own component.
  return (
    <View className="flex-row items-center gap-2">
      <ExpressHeaderPill />
      {Platform.OS === "android" ? <PushedHeaderActions /> : <HeaderNotificationBell />}
    </View>
  );
}

const STEPS: { key: ExpressStep; label: string }[] = [
  { key: "files", label: "Files" },
  { key: "preview", label: "Preview" },
  { key: "printer", label: "Printer" },
  { key: "pay", label: "Pay" },
];

/**
 * Files · Preview · Printer · Pay, drawn the one way every Express screen in
 * the reports draws it (1A336F51, CEB14BA0, DCF1099B): a thin rule per step
 * with its label under it. Rules up to and including the current one are lit
 * yellow, the current label is the one yellow word, and a step not reachable
 * yet is quiet and does nothing. Printer is left out where the API has no
 * printer choice. One style on every step, so moving on never reads as a
 * new flow (UX review C-04).
 */
export function ExpressStepBar({
  step,
  canGo,
  onStep,
  withPrinter = true,
  only = null,
}: {
  step: ExpressStep;
  canGo: (step: ExpressStep) => boolean;
  onStep: (step: ExpressStep) => void;
  withPrinter?: boolean;
  /** A group member's own files: Files and Preview only. */
  only?: ExpressStep[] | null;
}) {
  const steps = STEPS.filter((entry) => (only ? only.includes(entry.key) : withPrinter || entry.key !== "printer"));
  const currentIndex = steps.findIndex((entry) => entry.key === step);
  const labels = steps.map((entry) => entry.label);
  const fit = useStepLabelFit(labels);
  const labelClass = (label: string) =>
    label === steps[currentIndex]?.label ? "text-caption font-bold text-text-primary" : "text-caption text-text-muted";
  return (
    <View className="flex-row gap-2 px-4" accessibilityRole="tablist">
      {steps.map((entry, index) => {
        const current = entry.key === step;
        const lit = index <= currentIndex;
        const enabled = !current && canGo(entry.key);
        // The current step is selected, not disabled: a reader announces where
        // the client is. Yellow stays on the rule; the label is ink, because
        // 12 px amber on white reads at about 2.2:1 (review of C-04).
        return (
          <Pressable
            key={entry.key}
            onPress={() => enabled && onStep(entry.key)}
            disabled={!enabled && !current}
            accessibilityRole="tab"
            accessibilityLabel={entry.label}
            accessibilityState={{ selected: current, disabled: !enabled && !current }}
            aria-selected={current}
            className="gg-touch flex-1 justify-center gap-1"
            onLayout={index === 0 ? fit.onRoom : undefined}
          >
            <View testID={`express-step-rule-${entry.key}`} className={lit ? "h-1 rounded-pill bg-action-yellow" : "h-1 rounded-pill bg-outline"} />
            <Text className={labelClass(entry.label)} style={fit.style} numberOfLines={1}>
              {entry.label}
            </Text>
          </Pressable>
        );
      })}
      <StepLabelMeasurer labels={labels} classFor={labelClass} onNatural={fit.onNatural} />
    </View>
  );
}

/**
 * One accordion row: icon, name, the current value, and a chevron. The screen
 * keeps one open at a time, so the page never grows past the phone.
 */
export function ExpressRow({
  icon: Icon,
  title,
  value,
  open,
  onToggle,
  disabled = false,
  divided = true,
  children,
  trailing,
}: {
  icon: LucideIcon | "receipt" | "wallet" | "pin" | "members";
  title: string;
  value: string;
  open?: boolean;
  /** Absent for a row that opens a sheet instead of folding open. */
  onToggle?: () => void;
  disabled?: boolean;
  divided?: boolean;
  children?: ReactNode;
  /** Replaces the chevron, for a row whose control sits inline. */
  trailing?: ReactNode;
}) {
  const colors = useThemeColors();
  const reducedMotion = useReducedMotion();
  const folds = children !== undefined;
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 280 || (title.length + value.length > 30 && width < 412);
  const glyph = typeof Icon === "string"
    ? <PrintSticker name={Icon} size={28} />
    : <Icon size={18} color={colors.textSecondary} strokeWidth={2} aria-hidden />;
  return (
    <View className={divided ? "border-t border-outline-subtle" : undefined}>
      {trailing ? (
        // An inline control is its own button; the row around it is not one.
        <View className="min-h-12 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5">
          <View className="max-w-full flex-row items-center gap-3">
            {glyph}
            <Text className="min-w-0 shrink text-body font-medium text-text-primary">{title}</Text>
          </View>
          <View className="max-w-full shrink">{trailing}</View>
        </View>
      ) : (
        <Pressable
          onPress={onToggle}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`${title}: ${value}`}
          accessibilityState={{ disabled, ...(folds ? { expanded: Boolean(open) } : {}) }}
          className="min-h-12 flex-row items-center gap-3 px-4 py-2.5"
          style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
        >
          {glyph}
          <View className={stacked ? "min-w-0 flex-1 gap-0.5" : "min-w-0 flex-1 flex-row items-center gap-3"}>
            <Text className="text-body font-medium text-text-primary">{title}</Text>
            <Text className={`${stacked ? "" : "min-w-0 flex-1 text-right"} ${Icon === "receipt" ? "text-body-lg font-bold text-text-primary" : "text-body text-text-secondary"}`}>
              {value}
            </Text>
          </View>
          <View style={folds && open ? { transform: [{ rotate: "180deg" }] } : folds ? undefined : { transform: [{ rotate: "-90deg" }] }}>
            <ChevronDown size={18} color={colors.textMuted} strokeWidth={2} aria-hidden />
          </View>
        </Pressable>
      )}
      {folds && open ? (
        <Animated.View entering={reducedMotion ? undefined : FadeIn.duration(180)} className="px-4 pb-3">
          {children}
        </Animated.View>
      ) : null}
    </View>
  );
}

/** A row of choices inside an open accordion row. One is selected, drawn in ink, never yellow. */
export function ChoiceChips<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string; detail?: string; icon?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  const { fontScale } = useWindowDimensions();
  return (
    <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected, checked: selected }}
            accessibilityLabel={option.detail ? `${option.label}, ${option.detail}` : option.label}
            className={`min-h-12 max-w-full grow items-center justify-center rounded-field border py-2 ${fontScale > 1.5 ? "px-1" : "px-2"} ${selected ? "border-accent bg-accent" : "border-outline bg-surface"}`}
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            {option.icon ? <View aria-hidden className="mb-1">{option.icon}</View> : null}
            <Text className={selected ? "text-center text-button text-accent-on" : "text-center text-button text-text-primary"}>
              {option.label}
            </Text>
            {option.detail ? (
              <Text className={selected ? "text-center text-caption text-accent-on" : "text-center text-caption text-text-secondary"}>
                {option.detail}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}
