import { useRouter, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Keyboard, PanResponder, Platform, ScrollView, Text, useWindowDimensions, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";

import { Pressable } from "@/components/Pressable";
import { QuickActionIcon } from "@/components/QuickActionIcon";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useReorder } from "@/hooks/useReorder";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { foundingTesterView } from "@/lib/foundingTester";
import { bugRewardTag, lastOrder } from "@/lib/homeSummary";
import { quickActions, supportHoursLine, type QuickAction } from "@/lib/quickActions";
import { dragOffset, DISMISS_DISTANCE, SHEET_SPRING, shouldDismissOnRelease } from "@/lib/sheet";
import { startPrintHref } from "@/lib/startPrint";
import { useHomeSummary, useOwnHomeSummary } from "@/store/homeSummary";
import { usePlatformSettings } from "@/store/platformSettings";
import { useQuickActions } from "@/store/quickActions";
import { useSession } from "@/store/session";
import { useSupportChatStore } from "@/store/supportChat";

/** The navigator owns the bar. Only this overlay and its contents move. */
export function QuickActionsSheet({ bottom }: { bottom: number }) {
  const open = useQuickActions((s) => s.open);
  const hide = useQuickActions((s) => s.hide);
  const router = useRouter();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const user = useSession((s) => s.user);
  const summary = useOwnHomeSummary();
  const chatUnread = useSupportChatStore((s) => s.unreadCount);
  const schedule = usePlatformSettings((s) => s.settings?.operatingHours?.schedule ?? null);
  const { reorder } = useReorder();
  const owner = user?.id;
  const [history, setHistory] = useState<{ owner: string; previous: api.Order | null } | null>(null);

  // Fresh facts each time it opens: the order on the way and the last print
  // change while the client is elsewhere in the app.
  useEffect(() => {
    if (!open || !owner) return;
    let live = true;
    void useHomeSummary.getState().load(owner);
    void usePlatformSettings.getState().load().catch(() => null);
    api
      .listOrders()
      .then((rows) => {
        if (live) setHistory({ owner, previous: lastOrder(rows) });
      })
      .catch(() => {
        // A failed refresh can keep the same client’s last known print.
      });
    return () => {
      live = false;
    };
  }, [open, owner]);

  const tester = foundingTesterView(user);
  // Testers keep the row after earning the label: the screen is where the
  // mission voucher's code lives.
  const missions =
    tester?.kind === "missions"
      ? { done: tester.doneCount, total: tester.steps.length }
      : tester?.kind === "earned"
        ? { done: 5, total: 5 }
        : null;
  const previous = history && history.owner === owner ? history.previous : null;
  const actions = quickActions({
    startHref: startPrintHref(),
    chatUnread,
    supportLine: supportHoursLine(schedule),
    activeOrder: summary?.activeOrder ?? null,
    reorderTitle: previous?.title ?? null,
    bugReward: bugRewardTag(summary),
    missions,
  });

  // Kept mounted through the slide-out.
  const [closing, setClosing] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (!open) setClosing(true);
  }
  const translateY = useSharedValue(screenHeight);
  // What a tapped action does once the sheet has slid away.
  const after = useRef<(() => void) | undefined>(undefined);

  const finish = useCallback(() => {
    if (useQuickActions.getState().open) return;
    setClosing(false);
    const next = after.current;
    after.current = undefined;
    next?.();
  }, []);

  useEffect(() => {
    if (!open) return;
    after.current = undefined;
    Keyboard.dismiss();
    const dismiss = () => {
      hide();
      return true;
    };
    if (Platform.OS === "web") {
      const onKey = (event: KeyboardEvent) => {
        if (event.key === "Escape") dismiss();
      };
      document.addEventListener("keydown", onKey);
      return () => document.removeEventListener("keydown", onKey);
    }
    const back = BackHandler.addEventListener("hardwareBackPress", dismiss);
    return () => back.remove();
  }, [open, hide]);

  useEffect(() => {
    if (open) {
      translateY.set(reducedMotion ? 0 : withSpring(0, SHEET_SPRING));
      return;
    }
    if (!closing) return;
    translateY.set(
      withTiming(screenHeight, { duration: reducedMotion ? 0 : 200 }, (done) => {
        if (done) runOnJS(finish)();
      }),
    );
  }, [open, closing, reducedMotion, translateY, screenHeight, finish]);

  const dragStart = useSharedValue(0);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dy) > 4,
        onPanResponderGrant: () => dragStart.set(translateY.get()),
        onPanResponderMove: (_event, gesture) => translateY.set(dragOffset(dragStart.get(), gesture.dy)),
        onPanResponderRelease: (_event, gesture) => {
          if (shouldDismissOnRelease(translateY.get(), gesture.vy)) {
            hide();
            return;
          }
          translateY.set(withSpring(0, SHEET_SPRING));
        },
        onPanResponderTerminate: () => translateY.set(withSpring(0, SHEET_SPRING)),
      }),
    [translateY, dragStart, hide],
  );

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.get() }] }));
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateY.get(), [0, DISMISS_DISTANCE * 2], [1, 0], Extrapolation.CLAMP),
  }));

  const run = (item: QuickAction) => {
    if (item.disabledReason || !useQuickActions.getState().open) return;
    if (item.key === "reorder" && previous) {
      after.current = () => void reorder(previous);
    } else if (item.href) {
      const href = item.href as Href;
      after.current = () => router.push(href);
    } else {
      return;
    }
    hide();
  };

  if (!open && !closing) return null;

  return (
    <View
      testID="quick-actions-overlay"
      className="absolute inset-x-0 top-0 justify-end overflow-hidden"
      style={{ bottom, paddingTop: insets.top + 8 }}
      onAccessibilityEscape={hide}
    >
      <Animated.View style={[{ ...ABSOLUTE_FILL, backgroundColor: colors.scrim }, scrimStyle]}>
        <Pressable
          testID="quick-actions-scrim"
          accessibilityRole="button"
          accessibilityLabel="Dismiss quick actions"
          onPress={hide}
          className="flex-1"
        />
      </Animated.View>
      <Animated.View testID="quick-actions-sheet" className="shrink overflow-hidden rounded-t-xl bg-surface" style={sheetStyle}>
        <View {...pan.panHandlers} testID="quick-actions-grabber" className="gg-page pb-3 pt-2.5">
          <View className="mb-3 h-1 w-9 self-center rounded-pill bg-outline" />
          <Text className="text-h2 text-text-primary" accessibilityRole="header">Quick actions</Text>
        </View>
        <ScrollView
          testID="quick-actions-list"
          contentContainerClassName="gg-page pb-7"
          alwaysBounceVertical={false}
        >
          {actions.map((item) => (
            <ActionRow
              key={item.key}
              item={item}
              missions={item.key === "missions" ? missions : null}
              onPress={() => run(item)}
            />
          ))}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function ActionRow({ item, missions, onPress }: {
  item: QuickAction;
  missions: { done: number; total: number } | null;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const disabled = item.disabledReason != null;
  const primary = item.key === "start";
  const minor = item.key === "report" || item.key === "missions";
  const separator = !primary && !minor && item.key !== "track";
  const heading = primary ? "text-h3 text-action-yellow-on"
    : minor ? "text-body font-bold text-text-primary"
    : disabled ? "text-body-lg font-bold text-text-secondary"
    : "text-body-lg font-bold text-text-primary";
  const label = [item.title, item.badge, item.tag, item.detail].filter(Boolean).join(". ");

  return (
    <>
      {separator && <View className="ml-13 h-px bg-outline-subtle" />}
      {item.key === "report" && <View className="my-1.5 h-px bg-outline" />}
      <Pressable
        testID={`quick-action-${item.key}`}
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        className={`flex-row items-center gap-3 py-2 ${primary ? "mb-1.5 rounded-card bg-action-yellow px-3" : "px-0.5"}`}
        style={({ pressed }) => ({ minHeight: primary ? 68 : minor ? 49 : 64, opacity: pressed ? 0.7 : 1 })}
      >
        <View className={`items-center ${primary ? "w-12" : "w-10"} ${disabled ? "opacity-50" : ""}`}>
          <QuickActionIcon name={item.key} disabled={disabled} />
        </View>
        <View className="min-w-0 flex-1">
          <View className="flex-row flex-wrap items-center gap-x-2">
            <Text className={`shrink ${heading}`}>{item.title}</Text>
            {item.badge && (
              <View className="rounded-pill bg-error px-2">
                <Text className="text-caption font-bold text-accent-on">{item.badge}</Text>
              </View>
            )}
          </View>
          {!primary && !minor && <Text className="text-caption text-text-secondary">{item.detail}</Text>}
        </View>
        {item.tag && (
          <View className="rounded-sm bg-action-yellow-soft px-2 py-1">
            <Text className="text-caption font-bold text-rating-ink">{item.tag}</Text>
            <View className="absolute -left-0.5 top-1/2 -mt-0.5 h-1 w-1 rounded-pill bg-surface" />
            <View className="absolute -right-0.5 top-1/2 -mt-0.5 h-1 w-1 rounded-pill bg-surface" />
          </View>
        )}
        {missions && (
          <View className="flex-row items-center gap-1.5">
            <Svg width={18} height={18} viewBox="0 0 20 20" aria-hidden>
              <Circle cx={10} cy={10} r={8} strokeWidth={3} stroke={colors.outline} fill="none" />
              <Circle
                cx={10} cy={10} r={8} strokeWidth={3} stroke={colors.ratingInk} fill="none"
                strokeDasharray={[16 * Math.PI * missions.done / Math.max(1, missions.total), 16 * Math.PI]}
                transform="rotate(-90 10 10)"
              />
            </Svg>
            <Text className="text-caption font-bold text-text-primary">{item.detail}</Text>
          </View>
        )}
        {!disabled && (
          <Svg width={primary ? 22 : 17} height={primary ? 22 : 17} viewBox="0 0 24 24" aria-hidden>
            <Path
              d={primary ? "M4 12h16m-7-7 7 7-7 7" : "M9 5l7 7-7 7"}
              stroke={primary ? colors.actionYellowOn : colors.textMuted}
              strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" fill="none"
            />
          </Svg>
        )}
      </Pressable>
    </>
  );
}

const ABSOLUTE_FILL = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const;
