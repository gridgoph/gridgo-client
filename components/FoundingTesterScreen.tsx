import { useFocusEffect, useRouter, type Href } from "expo-router";
import {
  ArrowRight,
  Award,
  Bug,
  Check,
  Copy,
  Lock,
  Sparkles,
  Star,
  Ticket,
  Trophy,
  UserPlus,
  Zap,
  type LucideIcon,
} from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { EmptyState } from "@/components/EmptyState";
import { startHowToOrder } from "@/components/ExpressGuideOverlay";
import { Pressable } from "@/components/Pressable";
import { QuestHelpModal, QuestMomentModal } from "@/components/quest/QuestModals";
import { QuestStreet } from "@/components/quest/QuestStreet";
import { Screen } from "@/components/Screen";
import { fontFamily } from "@/constants/fonts";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { copyText } from "@/lib/copyText";
import { HOW_TO_ORDER_HREF, showsHowToOrderBar } from "@/lib/expressGuide";
import {
  QUEST_LEVELS,
  bubbleLinesFor,
  currentQuestLevel,
  evaluateQuestMoments,
  hasBugReportBonus,
  hasFriendJoinedBonus,
  levelCardBadge,
  levelSpec,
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
  type FoundingTesterView,
  type MissionsView,
  type StepAction,
  type StepRow,
} from "@/lib/foundingTester";
import { VOUCHERS_ROUTE, bugRewardTag } from "@/lib/homeSummary";
import { REPORT_ROUTE } from "@/lib/quickActions";
import { startPrintHref } from "@/lib/startPrint";
import { exactTime, groupedCode, stubAmount } from "@/lib/vouchers";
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
  const questMemoryMap = useFoundingTester((s) => s.questMemory);
  const hydrated = useFoundingTester((s) => s.hydrated);
  const cartOpen = useCart(cartIsOpen);
  const openSurveys = useFoundingTester((s) => s.openSurveys);
  const guide = useExpressGuide((s) => s.guide);

  const [orders, setOrders] = useState<api.Order[] | undefined>(undefined);
  const [selection, setSelection] = useState<{ stage: number; level: number } | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  const view = foundingTesterView(user);
  const stage = questStage(view);
  const steps = questSteps(view);
  const defaultLevel = currentQuestLevel(view);
  const userId = user?.id ?? null;

  useFocusEffect(
    useCallback(() => {
      let live = true;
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
      };
    }, [refreshAccount]),
  );

  const bugTrophy = hasBugReportBonus(user, summary);
  const friendBonus = hasFriendJoinedBonus(invites);
  const bugTag = bugRewardTag(summary);
  const doneCount = view?.kind === "earned" ? steps.length : view?.kind === "missions" ? view.doneCount : 0;
  const totalSteps = steps.length || QUEST_LEVELS.length;

  const evaluation =
    hydrated && userId && view
      ? evaluateQuestMoments(questMemoryMap[userId], {
          doneCount,
          earned: view.kind === "earned",
          summaryLoaded: summary !== null,
          bugEarned: bugTrophy,
          invitesLoaded: invites !== null,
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

  return (
    <Screen edges={["bottom"]}>
      <ScrollView className="gg-screen" contentContainerStyle={{ paddingBottom: 32 }}>
        {view ? (
          <>
            {/* 1. 8-bit Davao street + HUD (reserved exact aspect height, zero layout shift) */}
            <View className="w-full items-center border-b-2 border-text-primary bg-canvas">
              <QuestStreet
                width={streetWidth}
                stage={stage}
                doneCount={doneCount}
                totalSteps={totalSteps}
                crowned={view.kind === "earned" || stage >= 5}
                bubbleLines={bubbleLinesFor(view)}
                hasBugTrophy={bugTrophy}
                hasFriendBonus={friendBonus}
                flashKey={flashKey}
                onHelp={() => setHelpOpen(true)}
              />
            </View>

            <View className="gg-page gap-4 pt-4">
              {/* 2. Level card */}
              {inspectedStep ? (
                <LevelCard
                  step={inspectedStep}
                  level={inspectedIndex + 1}
                  total={totalSteps}
                  action={inspectedAction}
                  onAction={go}
                />
              ) : null}

              {/* 3. Five upgrade tiles */}
              <UpgradeTilesRow
                steps={steps}
                selectedIndex={inspectedIndex}
                onSelect={(index) => setSelection({ stage, level: index + 1 })}
              />

              {/* 4. Rewards */}
              <RewardsSection
                view={view}
                voucher={missionVoucher(summary?.testerVoucher)}
                onUse={() => go(startPrintHref())}
                onWallet={() => go(VOUCHERS_ROUTE)}
              />

              {/* 5. Report a bug and Invite a friend */}
              <FooterRow
                bugTag={bugTag}
                bugTrophy={bugTrophy}
                friendBonus={friendBonus}
                friendJoinedCount={invites?.joined ?? 0}
                showInvite={canInvite(user)}
                onBug={() => go(REPORT_ROUTE)}
                onInvite={() => go(INVITE_ROUTE)}
              />
            </View>
          </>
        ) : (
          <View className="gg-page gap-4 pt-4">
            <EmptyState
              title="Not open for this account"
              body="The Founding User steps are for GRIDGO's first clients. You can still invite a friend."
            />
            <FooterRow
              bugTag={bugTag}
              bugTrophy={bugTrophy}
              friendBonus={friendBonus}
              friendJoinedCount={invites?.joined ?? 0}
              showInvite={canInvite(user)}
              onBug={() => go(REPORT_ROUTE)}
              onInvite={() => go(INVITE_ROUTE)}
            />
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
        moment={activeMoment}
        view={view}
        voucher={missionVoucher(summary?.testerVoucher)}
        onContinue={dismissMoment}
        onOpenWallet={() => {
          dismissMoment();
          go(VOUCHERS_ROUTE);
        }}
      />

      <QuestHelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </Screen>
  );
}

/* --------------------------------------------------------------------------
   2. Level card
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
  const colors = useThemeColors();
  const spec = levelSpecForKey(step.key);
  const current = step.status === "next";
  const done = step.status === "done";
  const waiting = current && !action ? stepWaiting(step.key) : null;

  return (
    <View
      testID="quest-level-card"
      accessibilityLabel={stepAccessibilityLabel(step, level - 1, total)}
      className="gap-3 rounded-card border-2 border-text-primary bg-surface p-4"
      style={{ minHeight: 168 }}
    >
      <View className="flex-row items-center justify-between gap-2">
        <View
          className={
            done
              ? "rounded-sm bg-action-yellow px-2.5 py-1"
              : current
                ? "rounded-sm bg-accent px-2.5 py-1"
                : "rounded-sm bg-surface-variant px-2.5 py-1"
          }
        >
          <Text
            testID="quest-level-badge"
            style={{
              fontFamily: fontFamily.pixel,
              fontSize: 9,
              lineHeight: 14,
              color: done ? colors.actionYellowOn : current ? colors.accentOn : colors.textMuted,
            }}
          >
            {levelCardBadge(level, step.status)}
          </Text>
        </View>
        <View className="flex-row items-center gap-1">
          {done ? (
            <>
              <Check size={14} color={colors.success} strokeWidth={2.5} />
              <Text className="text-caption font-bold text-success">Done</Text>
            </>
          ) : step.status === "later" ? (
            <>
              <Lock size={14} color={colors.textMuted} strokeWidth={2} />
              <Text className="text-caption text-text-muted">{stepStatusLine(step, level - 1)}</Text>
            </>
          ) : null}
        </View>
      </View>

      <View className="gap-1">
        <Text className="text-h3 text-text-primary">{step.title}</Text>
        <Text className="text-body text-text-secondary">{step.detail}</Text>
      </View>

      <View className="flex-row items-center gap-2 rounded-field border border-outline bg-surface-variant px-3 py-2">
        <Sparkles size={15} color={colors.brand} strokeWidth={2.25} />
        <Text className="min-w-0 flex-1 text-caption font-medium text-text-primary">
          {done ? `Unlocked: ${spec.upgrade}` : `Unlocks: ${spec.upgrade}`}
        </Text>
      </View>

      {action ? (
        <Pressable
          testID="quest-level-action"
          onPress={() => onAction(action.href)}
          accessibilityRole="button"
          className="gg-btn-primary w-full border-2 border-action-yellow-on"
          style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
        >
          <Text style={{ fontFamily: fontFamily.pixel, fontSize: 10, lineHeight: 15, color: colors.actionYellowOn }}>
            {action.label}
          </Text>
          <ArrowRight size={16} color={colors.actionYellowOn} strokeWidth={2.5} />
        </Pressable>
      ) : waiting ? (
        <Text testID="quest-level-waiting" className="text-caption text-text-secondary">
          {waiting}
        </Text>
      ) : null}
    </View>
  );
}

/* --------------------------------------------------------------------------
   3. Five upgrade tiles (done yellow, next blinks, locked grey)
   -------------------------------------------------------------------------- */

function UpgradeTilesRow({
  steps,
  selectedIndex,
  onSelect,
}: {
  steps: readonly StepRow[];
  selectedIndex: number;
  onSelect: (index: number) => void;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <View className="gap-2" testID="quest-upgrade-tiles">
      <Text className="text-overline text-text-muted">SHOP UPGRADES</Text>
      <View className="flex-row gap-2">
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
  const colors = useThemeColors();
  const spec = levelSpec(index + 1);
  const isDone = step.status === "done";
  const isNext = step.status === "next";
  const blink = useSharedValue(1);

  useEffect(() => {
    cancelAnimation(blink);
    if (!isNext || reduceMotion) {
      blink.value = 1;
      return;
    }
    blink.value = withRepeat(
      withSequence(
        withTiming(0.55, { duration: 550, easing: Easing.inOut(Easing.quad) }),
        withTiming(1, { duration: 550, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(blink);
  }, [blink, isNext, reduceMotion]);

  const blinkStyle = useAnimatedStyle(() => ({
    opacity: blink.value,
  }));

  return (
    <Pressable
      testID={`quest-tile-${index + 1}`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={stepAccessibilityLabel(step, index, total)}
      className="flex-1"
      style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}
    >
      <Animated.View
        style={[
          {
            minHeight: 62,
            borderRadius: 12,
            borderWidth: selected ? 2.5 : isNext ? 2 : 1,
            borderColor: selected
              ? colors.textPrimary
              : isDone
                ? colors.actionYellowOn
                : isNext
                  ? colors.brand
                  : colors.outline,
            backgroundColor: isDone
              ? colors.actionYellow
              : isNext
                ? colors.surface
                : colors.surfaceVariant,
            alignItems: "center",
            justifyContent: "center",
            paddingVertical: 8,
            paddingHorizontal: 4,
            gap: 4,
          },
          isNext ? blinkStyle : undefined,
        ]}
      >
        {isDone ? (
          <Star size={16} color={colors.actionYellowOn} fill={colors.actionYellowOn} strokeWidth={2.25} />
        ) : isNext ? (
          <Text style={{ fontFamily: fontFamily.pixel, fontSize: 10, lineHeight: 14, color: colors.textPrimary }}>
            {index + 1}
          </Text>
        ) : (
          <Lock size={14} color={colors.textMuted} strokeWidth={2} />
        )}
        <Text
          numberOfLines={1}
          className={
            isDone
              ? "text-caption font-bold text-action-yellow-on"
              : isNext
                ? "text-caption font-bold text-text-primary"
                : "text-caption text-text-muted"
          }
          style={{ fontSize: 11, lineHeight: 14 }}
        >
          {spec.tileLabel}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/* --------------------------------------------------------------------------
   4. Rewards
   -------------------------------------------------------------------------- */

function RewardsSection({
  view,
  voucher,
  onUse,
  onWallet,
}: {
  view: FoundingTesterView;
  voucher: api.HomeTesterVoucher | null;
  onUse: () => void;
  onWallet: () => void;
}) {
  if (view.kind === "earned") {
    return <EarnedRewardsCard view={view} voucher={voucher} onUse={onUse} onWallet={onWallet} />;
  }
  return <PendingRewardsCard view={view} />;
}

function PendingRewardsCard({ view }: { view: MissionsView }) {
  const colors = useThemeColors();
  return (
    <View testID="quest-rewards-card" className="gg-card gap-3">
      <View className="flex-row items-center justify-between gap-2">
        <Text style={{ fontFamily: fontFamily.pixel, fontSize: 10, lineHeight: 16, color: colors.textPrimary }}>
          REWARDS
        </Text>
        <Text className="text-caption font-medium text-text-secondary">
          {view.doneCount} of {view.steps.length} done
        </Text>
      </View>

      {view.complete ? (
        <Text className="text-body text-text-secondary">{completeLine(view)}</Text>
      ) : (
        <Text className="text-caption text-text-secondary">
          Finish all five steps to unlock your permanent label and voucher.
        </Text>
      )}

      <View className="flex-row flex-wrap gap-2">
        <View className="flex-row items-center gap-1.5 rounded-pill bg-accent px-3 py-1.5">
          <Award size={14} color={colors.accentOn} strokeWidth={2} />
          <Text className="text-caption font-bold text-accent-on">{FOUNDING_TESTER_LABEL} label</Text>
        </View>
        <View className="flex-row items-center gap-1.5 rounded-pill border border-outline bg-surface-variant px-3 py-1.5">
          <Ticket size={14} color={colors.textPrimary} strokeWidth={2} />
          <Text className="text-caption font-bold text-text-primary">
            Voucher · {FOUNDING_TESTER_REWARD_DAYS} days
          </Text>
        </View>
      </View>
    </View>
  );
}

function EarnedRewardsCard({
  view,
  voucher,
  onUse,
  onWallet,
}: {
  view: EarnedView;
  voucher: api.HomeTesterVoucher | null;
  onUse: () => void;
  onWallet: () => void;
}) {
  const colors = useThemeColors();
  const [copied, setCopied] = useState(false);
  const amount = voucher ? stubAmount(voucher.valueMinor) : view.reward ? stubAmount(view.reward.valueMinor) : null;
  const expires = voucher?.expiresAt ?? view.reward?.expiresAt ?? null;

  return (
    <View testID="earned-hero" className="gap-3 rounded-card border-2 border-action-yellow-on bg-action-yellow p-4">
      <View className="flex-row items-center gap-3">
        <View className="h-12 w-12 items-center justify-center rounded-pill bg-accent">
          <Award size={24} color={colors.accentOn} strokeWidth={2} />
        </View>
        <View className="min-w-0 flex-1">
          <Text style={{ fontFamily: fontFamily.pixel, fontSize: 9, lineHeight: 14, color: colors.actionYellowOn }}>
            QUEST COMPLETE
          </Text>
          <Text className="text-h2 text-action-yellow-on">You&apos;re a {view.label}!</Text>
          <Text className="text-caption text-action-yellow-on">Your label is now on your account.</Text>
        </View>
      </View>

      {amount ? (
        <View className="gap-1 rounded-card border-2 border-dashed border-action-yellow-on p-3">
          <Text className="text-overline text-action-yellow-on">
            YOUR VOUCHER{expires ? ` · EXPIRES ${exactTime(expires).toUpperCase()}` : ""}
          </Text>
          <View className="flex-row items-center justify-between gap-3">
            <View className="min-w-0 flex-1">
              <Text className="text-h1 text-action-yellow-on">{amount} off</Text>
              {voucher ? (
                <Text selectable className="text-body font-medium text-action-yellow-on" style={{ letterSpacing: 1 }}>
                  {groupedCode(voucher.code)}
                </Text>
              ) : null}
            </View>
            {voucher ? (
              <Pressable
                onPress={() => {
                  void copyText(voucher.code).then(setCopied);
                }}
                accessibilityRole="button"
                accessibilityLabel={copied ? "Code copied" : "Copy voucher code"}
                className="h-11 w-11 items-center justify-center rounded-field bg-accent"
              >
                {copied ? (
                  <Check size={18} color={colors.accentOn} strokeWidth={2.5} />
                ) : (
                  <Copy size={18} color={colors.accentOn} strokeWidth={2} />
                )}
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : (
        <Text className="text-body text-action-yellow-on">
          Your voucher shows in your wallet once GRIDGO has added it.
        </Text>
      )}

      <Pressable
        onPress={voucher ? onUse : onWallet}
        accessibilityRole="button"
        className="gg-btn bg-accent"
        style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
      >
        <Text className="text-button text-accent-on">
          {voucher ? "Use it on your next print" : "See my vouchers"}
        </Text>
        <ArrowRight size={16} color={colors.accentOn} strokeWidth={2.25} />
      </Pressable>
    </View>
  );
}

/* --------------------------------------------------------------------------
   5. Report a bug & Invite a friend
   -------------------------------------------------------------------------- */

function FooterRow({
  bugTag,
  bugTrophy,
  friendBonus,
  friendJoinedCount,
  showInvite,
  onBug,
  onInvite,
}: {
  bugTag: string | null;
  bugTrophy: boolean;
  friendBonus: boolean;
  friendJoinedCount: number;
  showInvite: boolean;
  onBug: () => void;
  onInvite: () => void;
}) {
  const bugDetail = bugTag
    ? `Earn ${bugTag} · once`
    : bugTrophy
      ? "Trophy in park"
      : "Tell GRIDGO what broke";

  const inviteDetail = friendBonus
    ? `${Math.max(1, friendJoinedCount)} joined · in park`
    : "Share your invite link";

  return (
    <View className="flex-row gap-3">
      <FooterTile
        icon={bugTrophy ? Trophy : Bug}
        title="Report a bug"
        detail={bugDetail}
        highlight={Boolean(bugTag) || bugTrophy}
        onPress={onBug}
      />
      {showInvite ? (
        <FooterTile
          icon={UserPlus}
          title="Invite a friend"
          detail={inviteDetail}
          highlight={friendBonus}
          onPress={onInvite}
        />
      ) : null}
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
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${detail}`}
      className="min-h-16 flex-1 flex-row items-center gap-3 rounded-card border border-outline bg-surface p-3"
      style={({ pressed }) => (pressed ? { opacity: 0.75 } : undefined)}
    >
      <View
        className={
          highlight
            ? "h-9 w-9 items-center justify-center rounded-pill bg-action-yellow"
            : "h-9 w-9 items-center justify-center rounded-pill bg-surface-variant"
        }
      >
        <Icon size={18} color={highlight ? colors.actionYellowOn : colors.textPrimary} strokeWidth={2} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-body font-bold text-text-primary" numberOfLines={1}>
          {title}
        </Text>
        <Text className="text-caption text-text-secondary" numberOfLines={2}>
          {detail}
        </Text>
      </View>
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
