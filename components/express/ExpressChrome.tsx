import { Check, ChevronDown, Zap, type LucideIcon } from "lucide-react-native";
import { HeaderTitle } from "expo-router/react-navigation";
import { useState, type ReactNode } from "react";
import { Platform, StyleSheet, Text, View, type TextStyle } from "react-native";
import { Pressable } from "@/components/Pressable";
import Animated, { FadeIn } from "react-native-reanimated";

import { HeaderNotificationBell } from "@/components/HeaderNotificationBell";
import { PushedHeaderActions } from "@/components/PushedHeaderActions";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { HEADER_TITLE_GAP, headerTitleScale } from "@/lib/headerTitle";
import { useThemeColors } from "@/hooks/useTheme";
import type { ExpressStep } from "@/store/express";

/** The header's mark: this is Express, not a custom print. */
export function ExpressPill() {
  const colors = useThemeColors();
  return (
    <View
      accessible
      accessibilityLabel="Express"
      className="flex-row items-center gap-1 rounded-pill bg-action-yellow px-2.5 py-1"
    >
      <Zap size={12} color={colors.actionYellowOn} fill={colors.actionYellowOn} strokeWidth={2} aria-hidden />
      <Text className="text-caption font-bold text-action-yellow-on">EXPRESS</Text>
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
export function ExpressHeaderTitle({ children, style, tintColor, onLayout, allowFontScaling }: Parameters<typeof HeaderTitle>[0]) {
  const [room, setRoom] = useState(0);
  const [natural, setNatural] = useState(0);
  const base = StyleSheet.flatten(style as TextStyle | undefined)?.fontSize ?? (Platform.OS === "android" ? 20 : 18);
  const scale = headerTitleScale(room, natural);
  return (
    <View
      style={{ flex: 1, justifyContent: "center", paddingEnd: HEADER_TITLE_GAP }}
      onLayout={(event) => setRoom(Math.floor(event.nativeEvent.layout.width))}
    >
      <HeaderTitle tintColor={tintColor} allowFontScaling={allowFontScaling} onLayout={onLayout} style={[style, scale < 1 ? { fontSize: base * scale } : null]}>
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
    { type: "custom" as const, element: <ExpressPill />, hidesSharedBackground: true },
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
 * The Express header's right side: the pill, then the bell every pushed
 * screen carries (#230) — and on Android the theme switch beside it.
 */
export function ExpressHeaderActions() {
  return (
    <View className="flex-row items-center gap-2">
      <ExpressPill />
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
 * Files · Preview · Printer · Pay. Every step is a button; one not reachable
 * yet is drawn quiet and does nothing. The current step is the bar's one
 * yellow. Printer is left out where the API has no printer choice.
 */
export function ExpressStepBar({
  step,
  canGo,
  onStep,
  withPrinter = true,
  only = null,
  rules = false,
}: {
  step: ExpressStep;
  canGo: (step: ExpressStep) => boolean;
  onStep: (step: ExpressStep) => void;
  withPrinter?: boolean;
  /** A group member's own files: Files and Preview only. */
  only?: ExpressStep[] | null;
  /**
   * Thin rules with a label under each, as the one-screen Preview draws them
   * (CEB14BA0): the current rule half lit, its label the one yellow word.
   */
  rules?: boolean;
}) {
  const colors = useThemeColors();
  const steps = STEPS.filter((entry) => (only ? only.includes(entry.key) : withPrinter || entry.key !== "printer"));
  const currentIndex = steps.findIndex((entry) => entry.key === step);
  if (rules) {
    return (
      <View className="flex-row gap-2 px-4 pb-2 pt-1" accessibilityRole="tablist">
        {steps.map((entry, index) => {
          const current = entry.key === step;
          const done = index < currentIndex;
          const enabled = !current && canGo(entry.key);
          return (
            <Pressable
              key={entry.key}
              onPress={() => enabled && onStep(entry.key)}
              disabled={!enabled}
              accessibilityRole="tab"
              accessibilityLabel={entry.label}
              accessibilityState={{ selected: current, disabled: !enabled && !current }}
              hitSlop={{ top: 12, bottom: 12 }}
              className="flex-1 gap-1"
            >
              <View className="h-1 flex-row overflow-hidden rounded-pill bg-outline">
                <View className="bg-action-yellow" style={{ flex: done ? 1 : current ? 0.5 : 0 }} />
              </View>
              <Text
                className={current ? "text-caption font-bold text-brand" : "text-caption text-text-muted"}
                numberOfLines={1}
              >
                {entry.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
  }
  return (
    <View className="flex-row items-center gap-1.5 px-4 pb-2 pt-1" accessibilityRole="tablist">
      {steps.map((entry, index) => {
        const current = entry.key === step;
        const done = index < currentIndex;
        const enabled = !current && canGo(entry.key);
        return (
          <Pressable
            key={entry.key}
            onPress={() => enabled && onStep(entry.key)}
            disabled={!enabled}
            accessibilityRole="tab"
            accessibilityLabel={entry.label}
            accessibilityState={{ selected: current, disabled: !enabled && !current }}
            className="gg-touch flex-1 justify-center"
          >
            <View
              className={
                current
                  ? "h-9 flex-row items-center justify-center gap-1.5 rounded-pill bg-action-yellow"
                  : "h-9 flex-row items-center justify-center gap-1.5 rounded-pill border border-outline bg-surface"
              }
              style={!current && !enabled && !done ? { opacity: 0.5 } : undefined}
            >
              {done ? <Check size={14} color={colors.success} strokeWidth={2.5} aria-hidden /> : null}
              <Text
                className={
                  current ? "text-button text-action-yellow-on" : "text-body font-medium text-text-secondary"
                }
              >
                {entry.label}
              </Text>
            </View>
          </Pressable>
        );
      })}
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
  divided = true,
  children,
  trailing,
}: {
  icon: LucideIcon;
  title: string;
  value: string;
  open?: boolean;
  /** Absent for a row that opens a sheet instead of folding open. */
  onToggle?: () => void;
  divided?: boolean;
  children?: ReactNode;
  /** Replaces the chevron, for a row whose control sits inline. */
  trailing?: ReactNode;
}) {
  const colors = useThemeColors();
  const reducedMotion = useReducedMotion();
  const folds = children !== undefined;
  return (
    <View className={divided ? "border-t border-outline-subtle" : undefined}>
      {trailing ? (
        // An inline control is its own button; the row around it is not one.
        <View className="min-h-12 flex-row items-center gap-3 px-4 py-2.5">
          <Icon size={18} color={colors.textSecondary} strokeWidth={2} aria-hidden />
          <Text className="min-w-0 flex-1 text-body font-medium text-text-primary">{title}</Text>
          {trailing}
        </View>
      ) : (
        <Pressable
          onPress={onToggle}
          accessibilityRole="button"
          accessibilityLabel={`${title}: ${value}`}
          accessibilityState={folds ? { expanded: Boolean(open) } : undefined}
          className="min-h-12 flex-row items-center gap-3 px-4 py-2.5"
          style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
        >
          <Icon size={18} color={colors.textSecondary} strokeWidth={2} aria-hidden />
          <Text className="text-body font-medium text-text-primary">{title}</Text>
          <Text className="min-w-0 flex-1 text-right text-body text-text-secondary" numberOfLines={1}>
            {value}
          </Text>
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
  options: { value: T; label: string; detail?: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <View className="flex-row gap-2" accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={option.detail ? `${option.label}, ${option.detail}` : option.label}
            className={
              selected
                ? "min-h-11 flex-1 items-center justify-center rounded-field border border-accent bg-accent px-2 py-1.5"
                : "min-h-11 flex-1 items-center justify-center rounded-field border border-outline bg-surface px-2 py-1.5"
            }
          >
            <Text className={selected ? "text-button text-accent-on" : "text-button text-text-primary"} numberOfLines={1}>
              {option.label}
            </Text>
            {option.detail ? (
              <Text className={selected ? "text-caption text-accent-on" : "text-caption text-text-muted"} numberOfLines={1}>
                {option.detail}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}
