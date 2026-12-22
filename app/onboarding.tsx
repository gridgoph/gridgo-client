import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Linking, ScrollView, Text, useWindowDimensions, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Pressable } from "@/components/Pressable";
import Animated, {
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GridgoLogo, logoRoleForClientAccount } from "@/components/GridgoLogo";
import { PrintStory } from "@/components/onboarding/PrintStory";
import { ArrowLeft } from "lucide-react-native";
import { useThemeColors } from "@/hooks/useTheme";
import { Xeno } from "@/components/onboarding/Xeno";
import { PrimaryButton } from "@/components/PrimaryButton";
import { PrioritySorter } from "@/components/PrioritySorter";
import { Screen } from "@/components/Screen";
import { onboardingSteps } from "@/data/onboarding";
import {
  onboardingPushButtons,
  onboardingPushMode,
  onboardingRankingButton,
  onboardingSkip,
  onboardingStepLabel,
} from "@/lib/onboardingFlow";
import { resolveOnboardingDismissTarget } from "@/lib/onboardingExit";
import { estimatePagerHeight } from "@/lib/onboardingStage";
import {
  displayOrder,
  isCompleteRanking,
  sameRanking,
  togglePlacement,
  type Priority,
} from "@/lib/priorities";
import { hasRanked, usePriorities } from "@/store/priorities";
import { usePush } from "@/store/push";
import { usePushPrompt } from "@/store/pushPrompt";
import { useSession } from "@/store/session";

/**
 * Client onboarding (gridgo-client#159).
 *
 * Six pages in `data/onboarding.ts` order: live tracking, the notification
 * ask, payment held by GRIDGO, the artwork check, ordering at any hour, and
 * the client's ranking. Nothing is asked before a client knows why: the
 * notification page follows the tracking page it explains, the OS dialog is
 * raised only by its button, and no page asks where the client is.
 *
 * The landing ladder sends every unranked client here, so a new client meets
 * it straight after sign-up; saving the ranking lands them Home, where the
 * order tutorial (`lib/tour.ts`) picks up. Settings replays it with
 * `returnTo=settings`. Exits go through `lib/onboardingExit.ts`; what Skip and
 * the yellow button do on each page is `lib/onboardingFlow.ts`.
 *
 * The print illustration stays mounted behind the full-width pager. Xeno
 * and the skyline move at different speeds as the pager scrolls.
 */
export default function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const { width, height: windowHeight, fontScale } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const { returnTo } = useLocalSearchParams<{ returnTo?: string | string[] }>();
  const accountType = useSession((s) => s.user?.accountType);

  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrollX = useSharedValue(0);
  const [greeting, setGreeting] = useState(0);
  const [index, setIndex] = useState(0);
  const lastWidth = useRef(width);
  useEffect(() => {
    if (lastWidth.current === width || width <= 0) return;
    lastWidth.current = width;
    scrollRef.current?.scrollTo({ x: index * width, animated: false });
  }, [index, width, scrollRef]);
  const [measuredPager, setMeasuredPager] = useState(0);
  const pagerHeight =
    measuredPager > 0
      ? measuredPager
      : estimatePagerHeight(windowHeight, insets.top, insets.bottom);
  const colors = useThemeColors();
  const [dragging, setDragging] = useState(false);
  const artHeight = Math.max(100, Math.min(width * 1.12, pagerHeight * 0.67, pagerHeight - 172 * fontScale));
  const total = onboardingSteps.length;
  const step = onboardingSteps[index];

  // Ranking: the order on screen, against the one GRIDGO holds.
  const saved = usePriorities((s) => s.ranking);
  const ranked = usePriorities(hasRanked);
  const saving = usePriorities((s) => s.saving);
  const saveError = usePriorities((s) => s.saveError);
  const [order, setOrder] = useState<Priority[]>(() => (saved ? [...saved] : []));
  const rows = displayOrder(order);

  // Notifications: what this phone can do, read without asking for anything.
  const pushSupported = usePush((s) => s.supported);
  const permission = usePush((s) => s.permission);
  const pushBusy = usePush((s) => s.busy);
  const pushMode = onboardingPushMode({ supported: pushSupported, permission });

  useEffect(() => {
    void usePush.getState().syncPermission();
    // Leaving drops an old save failure, so a replay is not greeted by it.
    return () => usePriorities.getState().clearSaveError();
  }, []);

  // The notification page is the explainer, so reaching it starts the
  // explainer's re-offer clock: the sheet on Home must not ask again a minute
  // later. Once per visit.
  const offerStamped = useRef(false);
  useEffect(() => {
    if (step?.kind !== "notifications" || offerStamped.current) return;
    offerStamped.current = true;
    usePushPrompt.getState().markOffered();
  }, [step?.kind]);

  const onScroll = useAnimatedScrollHandler((event) => {
    scrollX.value = event.contentOffset.x;
  });

  function onMomentumScrollEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setIndex(Math.max(0, Math.min(total - 1, Math.round(event.nativeEvent.contentOffset.x / Math.max(width, 1)))));
  }

  function goTo(next: number) {
    if (saving || dragging || (step.kind === "notifications" && pushBusy)) return;
    const clamped = Math.max(0, Math.min(total - 1, next));
    scrollRef.current?.scrollTo({ x: clamped * width, animated: !reducedMotion && Math.abs(clamped - index) === 1 });
    setIndex(clamped);
  }

  function dismiss() {
    useSession.getState().clearJustProvisioned();
    const target = resolveOnboardingDismissTarget(returnTo, router.canGoBack());
    if (target.type === "back") {
      router.back();
      return;
    }
    router.replace(target.href as Href);
  }

  function onPagerLayout(event: LayoutChangeEvent) {
    const next = event.nativeEvent.layout.height;
    setMeasuredPager((current) => (current === next ? current : next));
  }

  const skip = onboardingSkip(onboardingSteps, index, ranked);
  function onSkip() {
    if (!skip) return;
    if (skip.type === "to_ranking") goTo(skip.index);
    else dismiss();
  }

  function place(priority: Priority) {
    // Functional update: quick taps all read the same render's `order`.
    setOrder((current) => togglePlacement(current, priority));
    if (saveError) usePriorities.getState().clearSaveError();
  }

  function resetRanking() {
    setOrder(saved ? [...saved] : []);
    if (saveError) usePriorities.getState().clearSaveError();
  }

  async function saveRanking() {
    if (saving || dragging || !isCompleteRanking(order)) return;
    const kept = await usePriorities.getState().save(order);
    if (kept) dismiss();
  }

  async function enableNotifications() {
    // The OS dialog, raised by this tap and nothing else. Whatever the answer,
    // the client moves on: a refusal is theirs to give.
    await usePush.getState().enable();
    goTo(index + 1);
  }

  const pushButtons = onboardingPushButtons(pushMode);
  const rankingButton = onboardingRankingButton({
    complete: isCompleteRanking(order),
    saving,
    upToDate: sameRanking(order, saved),
    failed: Boolean(saveError),
  });

  const primaryLabel =
    step.kind === "notifications"
      ? pushBusy
        ? "Waiting for your phone…"
        : pushButtons.primary.label
      : step.kind === "ranking"
        ? rankingButton.label
        : "Next";
  const primaryDisabled =
    step.kind === "notifications"
      ? pushBusy
      : step.kind === "ranking"
        ? rankingButton.disabled
        : false;
  const locked = dragging || saving || (step.kind === "notifications" && pushBusy);
  const laterLabel = step.kind === "notifications" ? pushButtons.later : null;

  function onPrimary() {
    if (step.kind === "notifications") {
      const action = pushButtons.primary.action;
      if (action === "enable") {
        void enableNotifications();
        return;
      }
      if (action === "open_settings") void Linking.openSettings();
      goTo(index + 1);
      return;
    }
    if (step.kind === "ranking") {
      if (rankingButton.action === "save") void saveRanking();
      if (rankingButton.action === "finish") dismiss();
      return;
    }
    goTo(index + 1);
  }

  return (
    <Screen edges={["top", "bottom"]}>
      <View className="gg-page flex-row items-center justify-between gap-2 py-2">
        <View><GridgoLogo size={27} role={logoRoleForClientAccount(accountType)} /></View>
        <View className="flex-row items-center gap-3" style={{ minHeight: 44 }}>
          <Text className="text-caption text-text-secondary" accessibilityLiveRegion="polite"
            accessibilityRole="adjustable" accessibilityLabel="Onboarding step"
            accessibilityValue={{ min: 1, max: total, now: index + 1, text: `Step ${index + 1} of ${total}` }}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={({ nativeEvent }) => goTo(index + (nativeEvent.actionName === "increment" ? 1 : -1))}>
            {onboardingStepLabel(index, total)}
          </Text>
          {skip ? (
            <Pressable onPress={onSkip} disabled={locked} accessibilityRole="button"
              accessibilityLabel={skip.label} className="gg-touch items-end justify-center active:opacity-60">
              <Text className="text-button text-text-primary">Skip</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <View className="flex-1 overflow-hidden" onLayout={onPagerLayout}>
        <PrintStory width={width} height={artHeight} scrollX={scrollX} active={index} greeting={greeting} />
        <Animated.ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          scrollEnabled={!locked}
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          onMomentumScrollEnd={onMomentumScrollEnd}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
          bounces={false}
        >
          {onboardingSteps.map((page, pageIndex) => (
            <Page
              key={page.id}
              active={pageIndex === index}
              index={pageIndex}
              scrollX={scrollX}
              width={width}
              height={pagerHeight}
            >
              <ScrollView
                scrollEnabled={!dragging}
                nestedScrollEnabled
                overScrollMode="never"
                contentContainerStyle={{ flexGrow: 1 }}
                showsVerticalScrollIndicator={false}
              >
                {page.kind === "ranking" ? (
                  <View className="gg-page grow gap-4 bg-canvas pb-4 pt-3">
                    <View className="gap-2">
                      <View className="flex-row items-center gap-3">
                        <View aria-hidden style={{ width: 54, height: 38 }}><Xeno /></View>
                        <Text className="flex-1 text-h2 text-text-primary" accessibilityRole="header">{page.title}</Text>
                      </View>
                      <Text className="text-body text-text-secondary">
                        {ranked ? "Drag the handles or tap a row to change your order." : page.body}
                      </Text>
                    </View>
                    {isCompleteRanking(rows) ? (
                      <PrioritySorter
                        order={rows}
                        disabled={saving}
                        placement={ranked ? undefined : { count: order.length, onPlace: place }}
                        onDragging={setDragging}
                        onChange={(next) => {
                          setOrder([...next]);
                          usePriorities.getState().clearSaveError();
                        }}
                      />
                    ) : null}
                    <View className="flex-row flex-wrap items-center justify-between gap-1">
                      {!ranked ? (
                        <Text className="text-caption text-text-secondary" accessibilityLiveRegion="polite">
                          {order.length} of 4 ranked
                        </Text>
                      ) : null}
                      {order.length > 0 && !sameRanking(order, saved) ? (
                        <Pressable onPress={resetRanking} disabled={locked} accessibilityRole="button"
                          className="gg-touch items-center justify-center active:opacity-60">
                          <Text className="text-button text-text-secondary">{ranked ? "Restore saved order" : "Start over"}</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                ) : (
                  <>
                    <Pressable
                      style={{ height: artHeight }}
                      disabled={reducedMotion || locked}
                      accessible={!reducedMotion}
                      accessibilityRole="button"
                      accessibilityLabel="Wave to Xeno"
                      onPress={() => setGreeting((n) => n + 1)}
                    />
                    <View className="gg-page grow items-center gap-3 bg-canvas pb-4 pt-4">
                      <Text className="text-center text-h1 text-text-primary" accessibilityRole="header">{page.title}</Text>
                      <Text className="max-w-sm text-center text-body-lg text-text-secondary">{page.body}</Text>
                      {page.kind === "notifications" && pushButtons.status ? (
                        <Text className="text-center text-body font-medium text-text-primary">{pushButtons.status}</Text>
                      ) : null}
                    </View>
                  </>
                )}
              </ScrollView>
            </Page>
          ))}
        </Animated.ScrollView>
      </View>

      <View className="gg-page gap-2 pb-3">
        {step.kind === "ranking" && saveError && !saving ? (
          <Text accessibilityRole="alert" className="text-body text-error">Not saved. {saveError}</Text>
        ) : null}
        <View className="flex-row items-center gap-3">
          {laterLabel ? (
            <Pressable key="later" accessibilityLabel={laterLabel} onPress={() => goTo(index + 1)} disabled={locked} accessibilityRole="button"
              className="gg-touch max-w-[35%] items-center justify-center px-1 active:opacity-60">
              <Text className="text-center text-button text-text-secondary">{laterLabel}</Text>
            </Pressable>
          ) : index > 0 ? (
            <Pressable onPress={() => goTo(index - 1)} disabled={locked} accessibilityRole="button"
              accessibilityLabel="Previous step" className="gg-touch items-center justify-center rounded-field border border-outline bg-surface active:opacity-60">
              <ArrowLeft color={colors.textPrimary} size={20} aria-hidden />
            </Pressable>
          ) : null}
          <View className="min-w-0 flex-1">
            <PrimaryButton label={primaryLabel} onPress={onPrimary} disabled={primaryDisabled || locked} tall />
          </View>
        </View>
      </View>
    </Screen>
  );
}

type PageProps = {
  active: boolean;
  index: number;
  scrollX: SharedValue<number>;
  width: number;
  height: number;
  children: ReactNode;
};

/** One page of the pager, faded by how far it is from centre. */
function Page({ active, index, scrollX, width, height, children }: PageProps) {
  const reducedMotion = useReducedMotion();

  const style = useAnimatedStyle(() => {
    if (reducedMotion) return { opacity: 1 };
    const page = width > 0 ? scrollX.value / width : 0;
    const distance = Math.min(1, Math.abs(page - index));
    return { opacity: 1 - distance, transform: [{ translateY: distance * 22 }] };
  });

  return (
    <Animated.View
      aria-hidden={!active}
      style={[{ width, height: height > 0 ? height : undefined }, style]}
    >
      {children}
    </Animated.View>
  );
}
