import { useFocusEffect, useRouter, type Href } from "expo-router";
import { ArrowRight, Award, Bug, Crown, Printer, Store, Ticket, UserPlus, Zap, type LucideIcon } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { EmptyState } from "@/components/EmptyState";
import { startHowToOrder } from "@/components/ExpressGuideOverlay";
import { Pressable } from "@/components/Pressable";
import { PixelPanel, PixelStar, PixelText, QuestLabel, RooftopSignIcon, ScooterIcon, useQuestPalette } from "@/components/quest/QuestKit";
import { QuestHelpModal, QuestMomentModal } from "@/components/quest/QuestModals";
import { QuestStreet } from "@/components/quest/QuestStreet";
import { Screen } from "@/components/Screen";
import { fontFamily } from "@/constants/fonts";
import { questColors } from "@/constants/theme";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { HOW_TO_ORDER_HREF, showsHowToOrderBar } from "@/lib/expressGuide";
import {
  QUEST_LEVELS,
  bubbleLinesFor,
  currentQuestLevel,
  evaluateQuestMoments,
  hasBugReportBonus,
  hasFriendJoinedBonus,
  levelCardBadge,
  levelSpecForKey,
  questLevelAction,
  questStage,
  questSteps,
  type QuestMoment,
} from "@/lib/foundingQuest";
import {
  FOUNDING_TESTER_LABEL,
  FOUNDING_TESTER_REWARD_DAYS,
  INVITE_ROUTE,
  canInvite,
  completeLine,
  foundingTesterView,
  missionVoucher,
  stepAccessibilityLabel,
  stepStatusLine,
  stepWaiting,
  type EarnedView,
  type MissionsView,
  type StepAction,
  type StepRow,
} from "@/lib/foundingTester";
import { VOUCHERS_ROUTE, bugRewardTag } from "@/lib/homeSummary";
import { REPORT_ROUTE } from "@/lib/quickActions";
import { startPrintHref } from "@/lib/startPrint";
import { exactTime, stubAmount } from "@/lib/vouchers";
import { cartIsOpen, useCart } from "@/store/cart";
import { useExpressGuide } from "@/store/expressGuide";
import { useFoundingTester } from "@/store/foundingTester";
import { useHomeSummary, useOwnHomeSummary } from "@/store/homeSummary";
import { useSession } from "@/store/session";

/**
 * Founding User — Xeno's Printshop Builder (client#571), opened from Home's
 * smart tile and the "+" sheet — and as the once-a-day mission popup (`popup`).
 *
 * Screen, top to bottom:
 * 1. 8-bit Davao street with HUD (STAGE 1, stars done out of 5, ? help)
 * 2. Level card (LEVEL n - NOW, step name, what counts, upgrade, 1 button)
 * 3. Five upgrade tiles (done yellow, next blinks, locked grey; tap to inspect)
 * 4. Rewards (Founding User label + 30-day voucher, code/copy once earned)
 * 5. Report a bug & Invite a friend
 *
 * Every tick and bonus is GRIDGO's: this screen never marks a step done.
 */
export function FoundingTesterScreen({ popup = false }: { popup?: boolean }) {
  const router = useRouter();
  const { width: windowWidth } = useWindowDimensions();
  const user = useSession((s) => s.user);
  const refreshAccount = useSession((s) => s.refresh);
  const summary = useOwnHomeSummary();
  const invites = useFoundingTester((s) => s.invites);
  const friendsDownloaded = useFoundingTester((s) => s.friendsDownloaded);
  const palette = useQuestPalette();
  const questMemoryMap = useFoundingTester((s) => s.questMemory);
  const hydrated = useFoundingTester((s) => s.hydrated);
  const cartOpen = useCart(cartIsOpen);
  const openSurveys = useFoundingTester((s) => s.openSurveys);
  const guide = useExpressGuide((s) => s.guide);

  const [orders, setOrders] = useState<api.Order[] | undefined>(undefined);
  const [selection, setSelection] = useState<{ stage: number; level: number } | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  // Every level button pushes a screen over this one; the street holds still
  // underneath rather than animating behind the client's order.
  const [focused, setFocused] = useState(true);
  const lastLoadAt = useRef(0);

  const view = foundingTesterView(user);
  const stage = questStage(view);
  const steps = questSteps(view);
  const defaultLevel = currentQuestLevel(view);
  const userId = user?.id ?? null;

  useFocusEffect(
    useCallback(() => {
      let live = true;
      setFocused(true);
      // Coming back from a pushed screen a moment later re-reads nothing: a
      // step only moves when GRIDGO confirms it, which takes longer than this.
      const now = Date.now();
      if (now - lastLoadAt.current < FOCUS_RELOAD_MS) {
        return () => {
          live = false;
          setFocused(false);
        };
      }
      lastLoadAt.current = now;
      void refreshAccount();
      void useHomeSummary.getState().load(useSession.getState().user?.id ?? null);
      void useFoundingTester.getState().loadProgress();
      void useFoundingTester.getState().loadOpenSurveys();
      void useExpressGuide.getState().load(useSession.getState().user?.id ?? null);
      api
        .listOrders()
        .then((rows) => {
          if (live) setOrders(rows);
        })
        .catch(() => {
          // Step buttons fall back to the Orders tab.
        });
      return () => {
        live = false;
        setFocused(false);
      };
    }, [refreshAccount]),
  );

  const bugTrophy = hasBugReportBonus(user, summary);
  const friendBonus = hasFriendJoinedBonus(invites, friendsDownloaded);
  const bugAmountTag = summary?.bugReport ? stubAmount(summary.bugReport.amountMinor) : null;
  const bugTag = bugRewardTag(summary);
  const doneCount = view?.kind === "earned" ? steps.length : view?.kind === "missions" ? view.doneCount : 0;
  const totalSteps = steps.length || QUEST_LEVELS.length;

  const evaluation =
    hydrated && userId && view
      ? evaluateQuestMoments(questMemoryMap[userId], {
          doneCount,
          earned: view.kind === "earned",
          summaryLoaded: summary?.bugReport != null,
          bugEarned: bugTrophy,
          // Either source can confirm a friend. Only both can rule one out.
          invitesLoaded: friendBonus || (invites !== null && friendsDownloaded !== undefined),
          friendEarned: friendBonus,
        })
      : null;
  const activeMoment: QuestMoment | null = evaluation?.moment ?? null;
  const flashKey = activeMoment?.kind === "level_clear" ? activeMoment.toStage : 0;

  // Persist initial baselines into Zustand (external store sync only, no React setState).
  useEffect(() => {
    if (!userId || !evaluation) return;
    useFoundingTester.getState().recordQuestBaseline(userId, evaluation.baseline);
  }, [evaluation, userId]);

  const dismissMoment = () => {
    if (activeMoment && userId) {
      useFoundingTester.getState().markQuestMoment(userId, activeMoment);
    }
  };

  // Quest complete is the screen itself: its stars pop once, then the moment is spent.
  const reduceMotion = useReducedMotion();
  const celebrating = activeMoment?.kind === "quest_complete" && view?.kind === "earned";
  useEffect(() => {
    if (!celebrating || !userId) return;
    const timer = setTimeout(
      () => useFoundingTester.getState().markQuestMoment(userId, { kind: "quest_complete" }),
      reduceMotion ? 0 : STAR_POP_MS * 5 + 400,
    );
    return () => clearTimeout(timer);
  }, [celebrating, reduceMotion, userId]);

  const go = (href: string) => {
    if (href === HOW_TO_ORDER_HREF) startHowToOrder(router);
    else router.push(href as Href);
  };

  const inspectedLevel = selection?.stage === stage ? selection.level : defaultLevel;
  const inspectedIndex = Math.min(Math.max(0, inspectedLevel - 1), Math.max(0, steps.length - 1));
  const inspectedStep: StepRow | null = steps[inspectedIndex] ?? null;
  const inspectedAction: StepAction | null = inspectedStep
    ? questLevelAction(inspectedStep, {
        orders,
        openSurveyOrderIds: openSurveys ?? undefined,
        cartOpen,
        startHref: startPrintHref(),
        guideCompleted: guide?.guideCompleted,
      })
    : null;

  // Street fills the full viewport width cleanly (exact 390:420 aspect ratio).
  const streetWidth = Math.min(windowWidth, 480);

  const earnedView = view?.kind === "earned" ? view : null;
  const showInvite = canInvite(user);
  const celebrateComplete = celebrating;

  return (
    <Screen edges={["bottom"]}>
      <ScrollView overScrollMode="never" style={{ flex: 1, backgroundColor: palette.page }} contentContainerStyle={{ paddingBottom: 32 }}>
        {view ? (
          <>
            {/* 1. 8-bit Davao street + HUD (exact 390:420, no layout shift) */}
            <View style={{ width: "100%", alignItems: "center" }}>
              <QuestStreet
                width={streetWidth}
                stage={stage}
                doneCount={doneCount}
                totalSteps={totalSteps}
                crowned={earnedView !== null || stage >= 5}
                bubbleLines={bubbleLinesFor(view)}
                hasBugTrophy={bugTrophy}
                hasFriendBonus={friendBonus}
                flashKey={flashKey}
                onHelp={() => setHelpOpen(true)}
                questComplete={earnedView !== null}
                paused={!focused}
              />
            </View>

            <View style={{ paddingHorizontal: 12 }}>
              {earnedView ? (
                <QuestComplete
                  view={earnedView}
                  voucher={missionVoucher(summary?.testerVoucher)}
                  celebrate={celebrateComplete}
                  showInvite={showInvite}
                  onUse={() => go(startPrintHref())}
                  onWallet={() => go(VOUCHERS_ROUTE)}
                  onInvite={() => go(INVITE_ROUTE)}
                />
              ) : (
                <>
                  {/* 2. Level card */}
                  {inspectedStep ? (
                    <View style={{ marginTop: 14 }}>
                      <LevelCard
                        step={inspectedStep}
                        level={inspectedIndex + 1}
                        total={totalSteps}
                        action={inspectedAction}
                        onAction={go}
                      />
                    </View>
                  ) : null}

                  {/* 3. Five upgrade tiles */}
                  <UpgradeTilesRow
                    paused={!focused}
                    steps={steps}
                    selectedIndex={inspectedIndex}
                    onSelect={(index) => setSelection({ stage, level: index + 1 })}
                  />

                  {/* 4. Rewards */}
                  {view.kind === "missions" ? <PendingRewards view={view} /> : null}

                  {/* 5. Report a bug and Invite a friend */}
                  <FooterRow bugTag={bugTag} showInvite={showInvite} onBug={() => go(REPORT_ROUTE)} onInvite={() => go(INVITE_ROUTE)} />
                </>
              )}
            </View>
          </>
        ) : (
          <View style={{ paddingHorizontal: 12, paddingTop: 16 }}>
            <EmptyState
              title="Not open for this account"
              body="The Founding User steps are for GRIDGO's first clients. You can still invite a friend."
            />
            <FooterRow bugTag={bugTag} showInvite={showInvite} onBug={() => go(REPORT_ROUTE)} onInvite={() => go(INVITE_ROUTE)} />
          </View>
        )}
      </ScrollView>

      {popup ? (
        <PopupBar
          howToOrder={showsHowToOrderBar(guide)}
          onHowToOrder={() => startHowToOrder(router)}
          onLater={() => router.back()}
        />
      ) : null}

      <QuestMomentModal
        moment={celebrateComplete ? null : activeMoment}
        steps={steps}
        bugAmount={bugAmountTag}
        onContinue={dismissMoment}
      />

      <QuestHelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </Screen>
  );
}

/** Focus re-reads (account, summary, steps, surveys, guide, orders) at most this often. */
const FOCUS_RELOAD_MS = 30_000;

/* --------------------------------------------------------------------------
   2. Level card (report: 366 wide, 3 px yellow line, 6 px drop)
   -------------------------------------------------------------------------- */

function LevelCard({
  step,
  level,
  total,
  action,
  onAction,
}: {
  step: StepRow;
  level: number;
  total: number;
  action: StepAction | null;
  onAction: (href: string) => void;
}) {
  const palette = useQuestPalette();
  const spec = levelSpecForKey(step.key);
  const current = step.status === "next";
  const waiting = current && !action ? stepWaiting(step.key) : null;

  return (
    <PixelPanel
      testID="quest-level-card"
      fill={palette.panel}
      line={questColors.yellow}
      drop={questColors.yellowDrop}
      radius={10}
    >
      <View
        accessible
        accessibilityLabel={stepAccessibilityLabel(step, level - 1, total)}
        style={{ paddingHorizontal: 14, paddingTop: 13 }}
      >
        <QuestLabel testID="quest-level-badge" color={palette.yellowInk}>
          {levelCardBadge(level, step.status)}
        </QuestLabel>
        <Text style={{ marginTop: 11, fontFamily: fontFamily.bold, fontSize: 21, lineHeight: 26, color: palette.title }}>
          {step.title}
        </Text>
        <Text style={{ marginTop: 9, fontFamily: fontFamily.regular, fontSize: 15, lineHeight: 20, color: palette.body }}>
          {spec.detail}
        </Text>
      </View>

      <View style={{ paddingHorizontal: 14, paddingTop: 13, paddingBottom: 14, gap: 12 }}>
        <PixelPanel fill={palette.panelHigh} line={palette.line} lineWidth={2} radius={6}>
          <View style={{ minHeight: 55, flexDirection: "row", alignItems: "center", paddingVertical: 7, paddingLeft: 10, paddingRight: 10, gap: 10 }}>
            <QuestLabel color={palette.label} style={{ fontSize: 8, lineHeight: 12, letterSpacing: 0 }}>
              UPGRADE
            </QuestLabel>
            <Text style={{ flex: 1, fontFamily: fontFamily.regular, fontSize: 15, lineHeight: 20, color: palette.title }}>
              <Text style={{ fontFamily: fontFamily.bold }}>{spec.upgrade}</Text> · {spec.upgradeLine}
            </Text>
          </View>
        </PixelPanel>

        {action ? (
          <PixelButton testID="quest-level-action" label={action.label} onPress={() => onAction(action.href)} />
        ) : waiting ? (
          <Text testID="quest-level-waiting" style={{ fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 20, color: palette.body }}>
            {waiting}
          </Text>
        ) : step.status !== "next" ? (
          <Text style={{ fontFamily: fontFamily.medium, fontSize: 14, lineHeight: 20, color: palette.body }}>
            {step.status === "done" ? "Done. Built on your street." : stepStatusLine(step, level - 1)}
          </Text>
        ) : null}
      </View>
    </PixelPanel>
  );
}

/** The game's yellow button: 3 px ink line, 5 px bevel, pixel label. */
function PixelButton({
  label,
  onPress,
  testID,
  height = 58,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  height?: number;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ height, opacity: pressed ? 0.85 : 1 })}
    >
      <PixelPanel fillHeight fill={questColors.yellow} line={questColors.ink} bevel={questColors.yellowBevel} bevelHeight={5} radius={6} style={{ flex: 1 }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 4 }}>
          <PixelText size={9} color={questColors.yellowOn}>
            {label}
          </PixelText>
        </View>
      </PixelPanel>
    </Pressable>
  );
}

/* --------------------------------------------------------------------------
   3. Five upgrade tiles (done yellow, next blinks, locked grey)
   -------------------------------------------------------------------------- */

const TILE_ICONS = [Store, Printer, null, null, Crown] as const;

function UpgradeTilesRow({
  paused,
  steps,
  selectedIndex,
  onSelect,
}: {
  paused: boolean;
  steps: readonly StepRow[];
  selectedIndex: number;
  onSelect: (index: number) => void;
}) {
  const palette = useQuestPalette();
  // Held still under reduced motion and while another screen covers this one.
  const reduceMotion = useReducedMotion() || paused;
  return (
    <View testID="quest-upgrade-tiles" style={{ marginTop: 14 }}>
      <QuestLabel color={palette.label}>BUILD YOUR SHOP · TAP TO SEE</QuestLabel>
      <View style={{ marginTop: 10, flexDirection: "row", gap: 6 }}>
        {steps.map((step, index) => (
          <UpgradeTile
            key={step.key}
            step={step}
            index={index}
            total={steps.length}
            selected={index === selectedIndex}
            reduceMotion={reduceMotion}
            onPress={() => onSelect(index)}
          />
        ))}
      </View>
    </View>
  );
}

function UpgradeTile({
  step,
  index,
  total,
  selected,
  reduceMotion,
  onPress,
}: {
  step: StepRow;
  index: number;
  total: number;
  selected: boolean;
  reduceMotion: boolean;
  onPress: () => void;
}) {
  const palette = useQuestPalette();
  const isDone = step.status === "done";
  const isNext = step.status === "next";
  const blink = useSharedValue(1);

  useEffect(() => {
    cancelAnimation(blink);
    if (!isNext || reduceMotion) {
      blink.value = 1;
      return;
    }
    // A hard 8-bit blink: on, then dim, never a fade.
    blink.value = withRepeat(
      withSequence(withTiming(1, { duration: 500 }), withTiming(0.35, { duration: 0 }), withTiming(0.35, { duration: 500 }), withTiming(1, { duration: 0 })),
      -1,
      false,
    );
    return () => cancelAnimation(blink);
  }, [blink, isNext, reduceMotion]);

  const blinkStyle = useAnimatedStyle(() => ({ opacity: blink.value }));

  const ink = isDone ? questColors.yellowOn : isNext ? palette.tileNextInk : palette.locked;
  const Icon = TILE_ICONS[index] ?? null;
  const fill = isDone ? questColors.yellow : isNext ? palette.tileNext : palette.tile;
  const line = selected ? palette.tileNextLine : palette.tileLine;
  const bevel = isDone ? questColors.yellowBevel : palette.tileBevel;

  return (
    <Pressable
      testID={`quest-tile-${index + 1}`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={stepAccessibilityLabel(step, index, total)}
      style={({ pressed }) => ({ flex: 1, height: 72, opacity: pressed ? 0.8 : 1 })}
    >
      <PixelPanel fillHeight fill={fill} line={line} bevel={bevel} bevelHeight={4} radius={8} style={{ flex: 1 }}>
        <Animated.View style={[{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingBottom: 4 }, isNext ? blinkStyle : undefined]}>
          {Icon ? (
            <Icon size={24} color={ink} strokeWidth={2} />
          ) : index === 2 ? (
            <ScooterIcon size={24} color={ink} />
          ) : (
            <RooftopSignIcon size={24} color={ink} />
          )}
          <QuestLabel color={ink}>{isDone ? "DONE" : `LV${index + 1}`}</QuestLabel>
        </Animated.View>
      </PixelPanel>
    </Pressable>
  );
}

/* --------------------------------------------------------------------------
   4. Rewards: "FINISH ALL 5 TO EARN" with the two rewards as pills
   -------------------------------------------------------------------------- */

function PendingRewards({ view }: { view: MissionsView }) {
  const palette = useQuestPalette();
  return (
    <View testID="quest-rewards-card" style={{ marginTop: 18, gap: 9 }}>
      {view.complete ? (
        <Text style={{ fontFamily: fontFamily.regular, fontSize: 15, lineHeight: 22, color: palette.body }}>{completeLine(view)}</Text>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8, rowGap: 9 }}>
        <QuestLabel color={palette.label}>FINISH ALL 5 TO EARN</QuestLabel>
        <View style={{ height: 30, justifyContent: "center", paddingHorizontal: 16, borderRadius: 999, backgroundColor: palette.pillFill }}>
          <Text style={{ fontFamily: fontFamily.medium, fontSize: 16, lineHeight: 22, color: palette.pillInk }}>
            {FOUNDING_TESTER_LABEL} label
          </Text>
        </View>
        <View style={{ height: 30, justifyContent: "center", paddingHorizontal: 16, borderRadius: 999, borderWidth: 1.5, borderColor: palette.title }}>
          <Text style={{ fontFamily: fontFamily.bold, fontSize: 16, lineHeight: 22, color: palette.title }}>
            Voucher · {FOUNDING_TESTER_REWARD_DAYS} days
          </Text>
        </View>
      </View>
    </View>
  );
}

/* --------------------------------------------------------------------------
   G. Quest complete: five stars, the title, the rewards and two buttons
   -------------------------------------------------------------------------- */

function QuestComplete({
  view,
  voucher,
  celebrate,
  showInvite,
  onUse,
  onWallet,
  onInvite,
}: {
  view: EarnedView;
  voucher: api.HomeTesterVoucher | null;
  celebrate: boolean;
  showInvite: boolean;
  onUse: () => void;
  onWallet: () => void;
  onInvite: () => void;
}) {
  const palette = useQuestPalette();
  const reduceMotion = useReducedMotion();
  const expires = voucher?.expiresAt ?? view.reward?.expiresAt ?? null;
  const voucherLine =
    view.rewardStatus === "existing_survey_reward"
      ? "Your earlier survey voucher counts"
      : view.rewardStatus === "voided"
        ? "Not issued for this account"
        : expires
          ? `Valid until ${exactTime(expires)}`
          : `Valid ${FOUNDING_TESTER_REWARD_DAYS} days`;

  return (
    <View testID="earned-hero" style={{ paddingTop: 16 }}>
      <View testID="quest-complete-stars" style={{ flexDirection: "row", justifyContent: "center", gap: 15 }}>
        {Array.from({ length: 5 }, (_, index) => (
          <PoppingStar key={index} delayMs={index * STAR_POP_MS} play={celebrate && !reduceMotion}>
            <PixelStar cell={5} color={questColors.yellow} />
          </PoppingStar>
        ))}
      </View>
      <Text style={{ marginTop: 14, textAlign: "center", fontFamily: fontFamily.bold, fontSize: 24, lineHeight: 30, color: palette.title }}>
        You&apos;re a {view.label}
      </Text>
      <Text style={{ marginTop: 6, textAlign: "center", fontFamily: fontFamily.regular, fontSize: 16, lineHeight: 23, color: palette.body, paddingHorizontal: 12 }}>
        Your shop is fully built and the road to Stage 2 is open.
      </Text>

      <PixelPanel fill={palette.panel} line={questColors.yellow} drop={questColors.yellowDrop} radius={10} style={{ marginTop: 16 }}>
        <View style={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 14, gap: 12 }}>
          <QuestLabel color={palette.yellowInk}>REWARDS UNLOCKED</QuestLabel>
          <RewardRow icon={Award} iconFill={questColors.white} title={`${view.label} label`} detail="Shows on your profile" />
          <RewardRow icon={Ticket} iconFill={questColors.yellow} title="Voucher" detail={voucherLine} />
        </View>
      </PixelPanel>

      <View style={{ marginTop: 14 }}>
        <PixelButton label={voucher ? "USE MY VOUCHER" : "SEE MY VOUCHERS"} height={60} onPress={voucher ? onUse : onWallet} />
      </View>
      {showInvite ? (
        <Pressable
          onPress={onInvite}
          accessibilityRole="button"
          style={({ pressed }) => ({
            marginTop: 10,
            height: 52,
            borderRadius: 8,
            borderWidth: 2,
            borderColor: palette.footerLine,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.75 : 1,
          })}
        >
          <Text style={{ fontFamily: fontFamily.bold, fontSize: 18, lineHeight: 24, color: palette.title }}>Invite a friend</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const STAR_POP_MS = 180;

function PoppingStar({ delayMs, play, children }: { delayMs: number; play: boolean; children: ReactNode }) {
  const pop = useSharedValue(play ? 0 : 1);
  useEffect(() => {
    if (!play) {
      pop.value = 1;
      return;
    }
    pop.value = 0;
    pop.value = withDelay(
      delayMs,
      withSequence(withTiming(1.3, { duration: 140, easing: Easing.out(Easing.cubic) }), withTiming(1, { duration: 120 })),
    );
  }, [delayMs, play, pop]);
  const style = useAnimatedStyle(() => ({ opacity: pop.value > 0 ? 1 : 0, transform: [{ scale: pop.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

function RewardRow({
  icon: Icon,
  iconFill,
  title,
  detail,
}: {
  icon: LucideIcon;
  iconFill: string;
  title: string;
  detail: string;
}) {
  const palette = useQuestPalette();
  return (
    <View accessible accessibilityLabel={`${title}. ${detail}`} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <PixelPanel fillHeight fill={iconFill} line={questColors.ink} radius={6} style={{ width: 50, height: 46 }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Icon size={22} color={questColors.ink} strokeWidth={2.25} />
        </View>
      </PixelPanel>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: fontFamily.bold, fontSize: 18, lineHeight: 24, color: palette.title }}>{title}</Text>
        <Text style={{ fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 19, color: palette.body }}>{detail}</Text>
      </View>
    </View>
  );
}

/* --------------------------------------------------------------------------
   5. Report a bug & Invite a friend (178 x 102 each, 10 apart)
   -------------------------------------------------------------------------- */

function FooterRow({
  bugTag,
  showInvite,
  onBug,
  onInvite,
}: {
  bugTag: string | null;
  showInvite: boolean;
  onBug: () => void;
  onInvite: () => void;
}) {
  return (
    <View style={{ marginTop: 19, flexDirection: "row", gap: 10 }}>
      <FooterTile
        icon={Bug}
        title="Report a bug"
        detail={bugTag ? `Earn ${bugTag} · once` : "Tell GRIDGO what broke"}
        highlight={Boolean(bugTag)}
        onPress={onBug}
      />
      {showInvite ? <FooterTile icon={UserPlus} title="Invite a friend" detail="Share your link" onPress={onInvite} /> : null}
    </View>
  );
}

function FooterTile({
  icon: Icon,
  title,
  detail,
  highlight,
  onPress,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
  highlight?: boolean;
  onPress: () => void;
}) {
  const palette = useQuestPalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${detail}`}
      style={({ pressed }) => ({ flex: 1, minHeight: 102, opacity: pressed ? 0.8 : 1 })}
    >
      <PixelPanel fillHeight fill={palette.panel} line={palette.footerLine} bevel={palette.line} bevelHeight={4} radius={10} style={{ flex: 1 }}>
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 14, paddingRight: 6, paddingVertical: 10 }}>
          <PixelPanel fillHeight fill={highlight ? questColors.yellow : palette.panelHigh} line={palette.line} lineWidth={2} radius={6} style={{ width: 40, height: 40 }}>
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Icon size={20} color={highlight ? questColors.ink : palette.title} strokeWidth={2} />
            </View>
          </PixelPanel>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontFamily: fontFamily.bold, fontSize: 16, lineHeight: 20, color: palette.title }}>{title}</Text>
            <Text style={{ fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 19, color: palette.body }}>{detail}</Text>
          </View>
        </View>
      </PixelPanel>
    </Pressable>
  );
}

/**
 * The popup's foot (used by `/mission`): the guide offered in one line while
 * it is not completed, and Later, which closes the popup until tomorrow.
 */
function PopupBar({
  howToOrder,
  onHowToOrder,
  onLater,
}: {
  howToOrder: boolean;
  onHowToOrder: () => void;
  onLater: () => void;
}) {
  const colors = useThemeColors();
  return (
    <View className="flex-row items-center gap-2 border-t border-outline-subtle bg-surface px-4 py-2">
      {howToOrder ? (
        <Pressable
          testID="how-to-order-bar"
          onPress={onHowToOrder}
          accessibilityRole="button"
          accessibilityLabel="How to order. A one-minute guide"
          className="min-h-12 flex-1 flex-row items-center gap-3 rounded-card bg-accent px-3"
          style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
        >
          <View className="h-7 w-7 items-center justify-center rounded-pill bg-action-yellow">
            <Zap size={14} color={colors.actionYellowOn} fill={colors.actionYellowOn} strokeWidth={2} />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-body font-bold text-accent-on">How to order</Text>
            <Text className="text-caption text-accent-on" style={{ opacity: 0.75 }}>
              1-minute guide
            </Text>
          </View>
          <ArrowRight size={16} color={colors.accentOn} strokeWidth={2.25} />
        </Pressable>
      ) : (
        <View className="flex-1" />
      )}
      <Pressable
        testID="mission-later"
        onPress={onLater}
        accessibilityRole="button"
        className="gg-touch min-h-12 items-center justify-center px-3"
        style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
      >
        <Text className="text-button text-text-secondary">Later</Text>
      </Pressable>
    </View>
  );
}
