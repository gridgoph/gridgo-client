import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BackHandler, Linking, ScrollView, Text, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { Pressable } from "@/components/Pressable";
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Headline } from "@/components/onboarding/Headline";
import { PrintJourney, type TileOrigin } from "@/components/onboarding/PrintJourney";
import { PrintPicker } from "@/components/onboarding/PrintPicker";
import { PrintPlan } from "@/components/onboarding/PrintPlan";
import { ArrowLeft } from "lucide-react-native";
import { useThemeColors } from "@/hooks/useTheme";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { PrioritySorter } from "@/components/PrioritySorter";
import { Screen } from "@/components/Screen";
import { onboardingSteps, type OnboardingStepId } from "@/data/onboarding";
import {
  onboardingPushButtons,
  onboardingPushMode,
  onboardingRankingButton,
  onboardingSkip,
  rankingIndex,
} from "@/lib/onboardingFlow";
import { resolveOnboardingDismissTarget } from "@/lib/onboardingExit";
import { estimatePagerHeight, sceneHeight, settlePage } from "@/lib/onboardingStage";
import { usePriorityDraft } from "@/hooks/usePriorityDraft";
import { isCompleteRanking } from "@/lib/priorities";
import { getProductCategories, productCategoriesNow } from "@/lib/api";
import { homeCategoryHref } from "@/lib/docsPage";
import { firstPrintChoices, printPlanAction, printPlanTitle, type FirstPrintChoice } from "@/lib/firstPrint";
import { oneOrderOn } from "@/lib/oneOrder";
import { orderFlowOn } from "@/lib/serviceOrder";
import { useFirstPrint } from "@/store/firstPrint";
import { usePlatformSettings } from "@/store/platformSettings";
import { usePriorities } from "@/store/priorities";
import { usePush } from "@/store/push";
import { usePushPrompt } from "@/store/pushPrompt";
import { useSession } from "@/store/session";

const TOTAL = onboardingSteps.length;
const RANKING = rankingIndex(onboardingSteps);
const RESULT = TOTAL - 1;
const STORY = ["check", "pay", "ride", "notifications"] as const;
/** Long enough to watch the print travel. The next tap never waits for it. */
const TRAVEL_MS = 640;
const SETTLE_MS = 380;

/**
 * Client onboarding (gridgo-client#159): one print, from idea to door.
 *
 * The first page asks what to print. The drawing they pick then travels through
 * the artwork check, the payment, the ride and the front door, where the
 * notification ask is; only its button can raise the OS dialog. The ranking
 * follows, and saving it opens a last page made from both answers whose button
 * starts that print.
 *
 * The landing ladder sends every unranked client here. Settings replays it with
 * `returnTo=settings`. Exits go through `lib/onboardingExit.ts`; what Skip and
 * the yellow button do on each page is `lib/onboardingFlow.ts`.
 *
 * `position` is the whole animation: a swipe writes it directly and a tap eases
 * it, so `PrintJourney` and the pages scrub forwards and backwards alike.
 */
export default function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const { width, height: windowHeight, fontScale } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const { returnTo } = useLocalSearchParams<{ returnTo?: string | string[] }>();

  const position = useSharedValue(0);
  const dragFrom = useSharedValue(0);
  const origin = useSharedValue<TileOrigin>({ x: 0, y: 0, dot: 0 });
  const [index, setIndex] = useState(0);
  const [measuredPager, setMeasuredPager] = useState(0);
  const pagerHeight =
    measuredPager > 0
      ? measuredPager
      : estimatePagerHeight(windowHeight, insets.top, insets.bottom);
  const colors = useThemeColors();
  const [dragging, setDragging] = useState(false);
  /** How tall each scene page's words came out, by step. */
  const [words, setWords] = useState<Partial<Record<OnboardingStepId, number>>>({});
  const wordsGuess = 190 * fontScale;
  // One height for the whole story, so the road never jumps between pages.
  const artHeight = sceneHeight(pagerHeight, Math.max(...STORY.map((id) => words[id] ?? wordsGuess)), width);
  const resultHeight = sceneHeight(pagerHeight, words.result ?? wordsGuess + 60, width);
  const step = onboardingSteps[index];

  // The first print. Kept on this phone, for this account.
  const owner = useSession((s) => s.user?.id) ?? null;
  const answer = useFirstPrint((s) => (s.owner === owner ? s.category : null));
  const [categories, setCategories] = useState(productCategoriesNow);
  const choices = firstPrintChoices(categories);
  const choice = choices.find((entry) => entry.code === answer) ?? null;
  const pager = useRef<View>(null);
  /** Counts every time the tiles may have moved under the picked print. */
  const [moved, setMoved] = useState(0);
  const servicesOn = usePlatformSettings((s) => orderFlowOn(s.settings) || oneOrderOn(s.settings));

  // Ranking: the order on screen, against the one GRIDGO holds.
  const { order, rows, placement, upToDate, ranked, reorder, restore } = usePriorityDraft();
  const saving = usePriorities((s) => s.saving);
  const saveError = usePriorities((s) => s.saveError);
  /** The result is made from a saved order, so an unsaved one cannot swipe to it. */
  const furthest = ranked && upToDate ? RESULT : RANKING;

  const pushSupported = usePush((s) => s.supported);
  const permission = usePush((s) => s.permission);
  const pushBusy = usePush((s) => s.busy);
  const pushMode = onboardingPushMode({ supported: pushSupported, permission });

  // A list that comes after this page was left would move the picked print's
  // tile unseen, and the print would return to the wrong one.
  const choosing = useRef(true);
  useEffect(() => { choosing.current = index === 0; }, [index]);

  useEffect(() => {
    void usePush.getState().syncPermission();
    void usePlatformSettings.getState().load().catch(() => null);
    let open = true;
    // This is a new customer's first screen, so nothing has read the list yet.
    getProductCategories().then((tree) => {
      if (!open || !choosing.current || !tree.length) return;
      setCategories(tree);
      setMoved((count) => count + 1);
    }).catch(() => null);
    // Leaving drops an old save failure, so a replay is not greeted by it.
    return () => {
      open = false;
      usePriorities.getState().clearSaveError();
    };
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

  const locked = dragging || saving || (step.kind === "notifications" && pushBusy);

  const show = useCallback((next: number, duration: number) => {
    setIndex(next);
    position.set(reducedMotion ? next : withTiming(next, { duration, easing: Easing.inOut(Easing.cubic) }));
  }, [position, reducedMotion]);

  function goTo(next: number) {
    if (locked) return;
    const clamped = Math.max(0, Math.min(furthest, next));
    // Skip jumps the story rather than playing it at speed.
    if (Math.abs(clamped - index) > 1) position.set(clamped > index ? clamped - 1 : clamped + 1);
    show(clamped, TRAVEL_MS);
  }

  // Android back turns the page back, and leaves only from the first one.
  const back = useRef<() => boolean>(() => false);
  useEffect(() => {
    back.current = () => {
      if (index === 0) return false;
      goTo(index - 1);
      return true;
    };
  });
  useFocusEffect(useCallback(() => {
    const handler = BackHandler.addEventListener("hardwareBackPress", () => back.current());
    return () => handler.remove();
  }, []));

  const settle = (next: number) => show(next, SETTLE_MS);
  const swipe = Gesture.Pan()
    .withTestId("onboarding-swipe")
    .enabled(!locked)
    .activeOffsetX([-12, 12])
    .failOffsetY([-14, 14])
    .onStart(() => {
      cancelAnimation(position);
      dragFrom.set(position.get());
    })
    .onUpdate(({ translationX }) => {
      if (reducedMotion) return;
      const next = dragFrom.get() - translationX / Math.max(width, 1);
      // A little give past the ends.
      position.set(next < 0 ? next * 0.2 : next > furthest ? furthest + (next - furthest) * 0.2 : next);
    })
    .onEnd(({ translationX, velocityX }, success) => {
      // A call or another app can take the finger away: the page goes back to where it was.
      runOnJS(settle)(success ? settlePage(index, translationX, velocityX, width, furthest) : index);
    });

  function dismiss() {
    useSession.getState().clearJustProvisioned();
    const target = resolveOnboardingDismissTarget(returnTo, router.canGoBack());
    if (target.type === "back") {
      router.back();
      return;
    }
    if (target.type === "dismissTo") {
      router.dismissTo(target.href);
      return;
    }
    router.replace(target.href as Href);
  }

  /** The activation moment: the picked category's own page, with Home (or Settings) under it. */
  function startPrint() {
    const href = (choice ? homeCategoryHref(choice.code, servicesOn) : "/request/category") as Href;
    dismiss();
    router.push(href);
  }

  function onPagerLayout(event: LayoutChangeEvent) {
    const next = event.nativeEvent.layout.height;
    setMeasuredPager((current) => (current === next ? current : next));
  }

  function choose(next: FirstPrintChoice) {
    useFirstPrint.getState().choose(owner, next.code);
  }

  function placeOrigin(x: number, y: number, dot: number) {
    if (index !== 0) return;
    pager.current?.measureInWindow((left, top) => {
      origin.set({ x: x - left - width / 2, y: y - top, dot });
    });
  }

  const skip = onboardingSkip(onboardingSteps, index, ranked);
  function onSkip() {
    if (!skip) return;
    if (skip.type === "to_ranking") goTo(skip.index);
    else dismiss();
  }

  async function saveRanking() {
    if (saving || dragging || !isCompleteRanking(order)) return;
    const kept = await usePriorities.getState().save(order);
    if (kept) show(RESULT, TRAVEL_MS);
  }

  async function enableNotifications() {
    // The OS dialog, raised by this tap and nothing else. Whatever the answer,
    // the client moves on: a refusal is theirs to give.
    await usePush.getState().enable();
    show(RANKING, TRAVEL_MS);
  }

  const pushButtons = onboardingPushButtons(pushMode);
  const rankingButton = onboardingRankingButton({
    complete: isCompleteRanking(order),
    saving,
    upToDate,
    failed: Boolean(saveError),
  });

  const primaryLabel =
    step.kind === "notifications"
      ? pushBusy
        ? "Waiting for your phone…"
        : pushButtons.primary.label
      : step.kind === "ranking"
        ? rankingButton.label
        : step.kind === "result"
          ? printPlanAction(choice)
          : "Next";
  const primaryDisabled =
    step.kind === "notifications"
      ? pushBusy
      : step.kind === "ranking"
        ? rankingButton.disabled
        : false;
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
      if (rankingButton.action === "finish") goTo(RESULT);
      return;
    }
    if (step.kind === "result") {
      startPrint();
      return;
    }
    goTo(index + 1);
  }

  const progress = useAnimatedStyle(() => ({
    width: `${Math.min(100, Math.max(0, (position.get() + 1) / TOTAL * 100))}%`,
  }));

  // Two big columns where the page has the height for three rows of them.
  const roomy = pagerHeight >= 560 && fontScale < 1.3;
  // Larger text needs the wide columns too, or the names break in the middle.
  const columns = roomy || fontScale > 1.05 ? 2 : 3;
  const tile = roomy
    ? Math.min(width * 0.36, (pagerHeight - 96) / 3 - 60)
    : Math.min(width * 0.27, 128);
  const topPriority = isCompleteRanking(order) ? order[0] : undefined;

  function pageBody(page: (typeof onboardingSteps)[number]) {
    if (page.kind === "pick") {
      return (
        <View className="gg-page grow gap-4 pb-4 pt-3">
          <Text className="text-h1 text-text-primary" accessibilityRole="header">{page.title}</Text>
          <View className="grow justify-center">
            <PrintPicker choices={choices} selected={choice?.code ?? null} columns={columns} size={tile}
              position={position} disabled={locked} moved={moved} onChoose={choose} onPlace={placeOrigin} />
          </View>
        </View>
      );
    }
    if (page.kind === "ranking") {
      return (
        <View className="gg-page grow gap-4 pb-4 pt-3">
          <View className="gap-2">
            <Text className="text-h1 text-text-primary" accessibilityRole="header">{page.title}</Text>
            <Text className="text-body text-text-secondary">
              {!placement ? "Drag the handles or tap a row to change your order."
                : order.length === 4 ? "Drag to adjust your choices, then save."
                : order.length > 0 ? "Tap your next choice. Tap a number to undo from there."
                : page.body}
            </Text>
          </View>
          {isCompleteRanking(rows) ? (
            <PrioritySorter
              order={rows}
              disabled={saving}
              placement={placement}
              onDragging={setDragging}
              onChange={reorder}
              entrance={{ position, page: RANKING, width }}
            />
          ) : null}
          <View className="flex-row flex-wrap items-center justify-between gap-1">
            {placement ? (
              <Text className="text-caption text-text-secondary" accessibilityLiveRegion="polite">
                {order.length} of 4 ranked
              </Text>
            ) : null}
            {order.length > 0 && !upToDate ? (
              <Pressable onPress={restore} disabled={locked} accessibilityRole="button"
                className="gg-touch items-center justify-center active:opacity-60">
                <Text className="text-button text-text-secondary">{ranked ? "Restore saved order" : "Start over"}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      );
    }
    const title = page.kind === "result" ? printPlanTitle(choice, topPriority)
      : page.id === "ride" && choice ? `Follow your ${choice.noun}` : page.title;
    return (
      <>
        <View style={{ height: page.kind === "result" ? resultHeight : artHeight }} />
        <View className="gg-page items-center gap-3 pb-4 pt-1"
          onLayout={({ nativeEvent: { layout } }) => {
            const height = Math.ceil(layout.height);
            setWords((current) => (current[page.id] === height ? current : { ...current, [page.id]: height }));
          }}>
          <Headline>{page.kind === "result" ? title.replace(", ", ",\n") : title}</Headline>
          {page.kind === "result" && isCompleteRanking(order) ? <PrintPlan ranking={order} /> : null}
          <Trail index={onboardingSteps.indexOf(page)} position={position} width={width}>
            <Text className="max-w-sm text-center text-body-lg text-text-secondary">{page.body}</Text>
            {page.kind === "notifications" && pushButtons.status ? (
              <Text className="text-center text-body font-medium text-text-primary">{pushButtons.status}</Text>
            ) : null}
          </Trail>
        </View>
      </>
    );
  }

  return (
    <Screen edges={["top", "bottom"]}>
      <View className="gg-page flex-row items-center gap-4 py-2" style={{ minHeight: 60 }}>
        {index > 0 ? (
          <Pressable onPress={() => goTo(index - 1)} disabled={locked} accessibilityRole="button"
            accessibilityLabel="Previous step" className="gg-touch items-center justify-center rounded-full bg-surface-variant active:opacity-60">
            <ArrowLeft color={colors.textPrimary} size={21} aria-hidden />
          </Pressable>
        ) : null}
        <View className="flex-1"
          accessible accessibilityRole="progressbar" accessibilityLabel="Print guide"
          accessibilityLiveRegion="polite"
          accessibilityValue={{ min: 1, max: TOTAL, now: index + 1, text: `Step ${index + 1} of ${TOTAL}` }}>
          <View className="overflow-hidden rounded-full bg-outline" style={{ height: 5 }}>
            <Animated.View style={[{ height: 5, borderRadius: 3, backgroundColor: colors.brand }, progress]} />
          </View>
        </View>
        {skip ? (
          <Pressable onPress={onSkip} disabled={locked} accessibilityRole="button"
            accessibilityLabel={skip.label} className="gg-touch items-center justify-center active:opacity-60">
            <Text className="text-button text-text-secondary">Skip</Text>
          </Pressable>
        ) : null}
      </View>

      <GestureDetector gesture={swipe} touchAction="pan-y">
        <View ref={pager} collapsable={false} className="flex-1 overflow-hidden" onLayout={onPagerLayout}>
          <PrintJourney position={position} origin={origin} width={width} height={artHeight} resultHeight={resultHeight} active={index}
            kind={choice?.kind ?? "sticker"} />
          {onboardingSteps.map((page, pageIndex) => (
            <Page key={page.id} active={pageIndex === index} index={pageIndex} position={position} width={width}>
              <ScrollView
                scrollEnabled={!dragging}
                nestedScrollEnabled
                overScrollMode="never"
                contentContainerStyle={{ flexGrow: 1 }}
                onScrollEndDrag={page.kind === "pick" ? () => setMoved((count) => count + 1) : undefined}
                onMomentumScrollEnd={page.kind === "pick" ? () => setMoved((count) => count + 1) : undefined}
                showsVerticalScrollIndicator={false}
              >
                {pageBody(page)}
              </ScrollView>
            </Page>
          ))}
        </View>
      </GestureDetector>

      <View className="gg-page gap-2 pb-3">
        {step.kind === "ranking" && saveError && !saving ? (
          <Text accessibilityRole="alert" className="text-body text-error">Not saved. {saveError}</Text>
        ) : null}
        <View className="flex-row items-center gap-3">
          {laterLabel || step.kind === "result" ? (
            <Pressable key="later" accessibilityLabel={laterLabel ?? (returnTo === "settings" ? "Back to Settings" : "Go to Home")}
              onPress={() => (laterLabel ? goTo(index + 1) : dismiss())} disabled={locked} accessibilityRole="button"
              className="gg-touch max-w-[35%] items-center justify-center px-2 active:opacity-60">
              <Text className="text-center text-button text-text-secondary">{laterLabel ?? (returnTo === "settings" ? "Settings" : "Home")}</Text>
            </Pressable>
          ) : null}
          <View className="min-w-0 flex-1">
            {step.kind === "pick" && !choice ? (
              // The question can wait. Yellow arrives with the answer.
              <SecondaryButton label="Not sure yet" onPress={onPrimary} disabled={locked} tall />
            ) : (
              <PrimaryButton label={primaryLabel} onPress={onPrimary} disabled={primaryDisabled || locked} tall />
            )}
          </View>
        </View>
      </View>
    </Screen>
  );
}

type PageProps = {
  active: boolean;
  index: number;
  position: SharedValue<number>;
  width: number;
  children: ReactNode;
};

/** One page's words. They cross at their own speed, ahead of the scene behind them. */
function Page({ active, index, position, width, children }: PageProps) {
  const style = useAnimatedStyle(() => {
    const offset = position.get() - index;
    return {
      opacity: interpolate(Math.abs(offset), [0, 0.55], [1, 0], "clamp"),
      transform: [{ translateX: -offset * width * 0.9 }],
    };
  });

  return (
    <Animated.View
      testID={`onboarding-page-${index}`}
      aria-hidden={!active}
      pointerEvents={active ? "auto" : "none"}
      style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }, style]}
    >
      {children}
    </Animated.View>
  );
}

/** The smaller words arrive just behind their heading. */
function Trail({ index, position, width, children }: Omit<PageProps, "active">) {
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: -(position.get() - index) * width * 0.35 }],
  }));
  return <Animated.View className="items-center gap-3" style={style}>{children}</Animated.View>;
}
