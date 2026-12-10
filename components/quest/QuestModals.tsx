import { Award, Star, Ticket, X } from "lucide-react-native";
import { useEffect } from "react";
import { Image, Modal, Platform, ScrollView, Text, View, type ImageStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { Pressable } from "@/components/Pressable";
import { fontFamily } from "@/constants/fonts";
import { images } from "@/constants/images";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors } from "@/hooks/useTheme";
import type * as api from "@/lib/api";
import type { QuestMoment } from "@/lib/foundingQuest";
import {
  FOUNDING_TESTER_LABEL,
  FOUNDING_TESTER_REWARD_DAYS,
  completeLine,
  type FoundingTesterView,
} from "@/lib/foundingTester";
import { exactTime, stubAmount } from "@/lib/vouchers";

type PixelImageStyle = ImageStyle & { imageRendering?: "pixelated" };
const PIXEL_IMAGE_STYLE: PixelImageStyle = Platform.OS === "web" ? { imageRendering: "pixelated" } : {};

/**
 * Once-only quest celebration pop-ups (Level clear, Quest complete, Bug
 * squashed, Friend joined) using transform and opacity animation only.
 */
export function QuestMomentModal({
  moment,
  view,
  voucher,
  onContinue,
  onOpenWallet,
}: {
  moment: QuestMoment | null;
  view: FoundingTesterView | null;
  voucher: api.HomeTesterVoucher | null;
  onContinue: () => void;
  onOpenWallet: () => void;
}) {
  const colors = useThemeColors();
  const reduceMotion = useReducedMotion();
  const pop = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (!moment) return;
    if (reduceMotion) {
      pop.value = 1;
      return;
    }
    pop.value = 0;
    pop.value = withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) });
  }, [moment, pop, reduceMotion]);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: pop.value,
    transform: [{ scale: 0.9 + pop.value * 0.1 }],
  }));

  if (!moment) return null;

  return (
    <Modal visible transparent animationType="none" onRequestClose={onContinue}>
      <View
        className="flex-1 items-center justify-center bg-scrim px-5"
        style={{ paddingVertical: 24 }}
      >
        <Animated.View
          testID={`quest-modal-${moment.kind}`}
          style={[
            {
              width: "100%",
              maxWidth: 360,
              borderWidth: 2,
              borderColor: colors.textPrimary,
              borderRadius: 16,
              backgroundColor: colors.surface,
              padding: 20,
            },
            cardStyle,
          ]}
        >
          {moment.kind === "level_clear" ? (
            <LevelClearBody
              level={moment.level}
              upgrade={moment.upgrade}
              reduceMotion={reduceMotion}
              onContinue={onContinue}
            />
          ) : moment.kind === "quest_complete" ? (
            <QuestCompleteBody
              view={view}
              voucher={voucher}
              reduceMotion={reduceMotion}
              onContinue={onContinue}
              onOpenWallet={onOpenWallet}
            />
          ) : moment.kind === "bug_squashed" ? (
            <BonusBody
              heading="BUG SQUASHED!"
              subtitle="Your bug report was accepted by GRIDGO."
              detail="A gold trophy now sits in Xeno's park to mark your catch."
              sprite={images.quest.trophy}
              spriteWidth={48}
              spriteHeight={72}
              onContinue={onContinue}
            />
          ) : (
            <BonusBody
              heading="FRIEND JOINED!"
              subtitle="A friend signed up with your invite link."
              detail="Your friend at a drafting table now sits in Xeno's park."
              sprite={images.quest.friend}
              spriteWidth={126}
              spriteHeight={66}
              onContinue={onContinue}
            />
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

function LevelClearBody({
  level,
  upgrade,
  reduceMotion,
  onContinue,
}: {
  level: number;
  upgrade: string;
  reduceMotion: boolean;
  onContinue: () => void;
}) {
  return (
    <View className="items-center gap-4">
      <Text
        style={{
          fontFamily: fontFamily.pixel,
          fontSize: 20,
          lineHeight: 28,
          color: "#d4a017",
          textAlign: "center",
        }}
      >
        CLEAR!
      </Text>
      <View className="flex-row items-center gap-2">
        {Array.from({ length: 5 }, (_, index) => (
          <PoppingStar
            key={index}
            earned={index < level}
            delayMs={index === level - 1 ? 180 : 0}
            pulse={index === level - 1}
            reduceMotion={reduceMotion}
          />
        ))}
      </View>
      <View className="rounded-field border-2 border-text-primary bg-action-yellow px-3 py-2">
        <Text
          style={{
            fontFamily: fontFamily.pixel,
            fontSize: 10,
            lineHeight: 16,
            color: "#1a1a1a",
            textAlign: "center",
          }}
        >
          NEW: {upgrade.toUpperCase()}
        </Text>
      </View>
      <Text className="text-center text-body text-text-secondary">
        Level {level} confirmed by GRIDGO. Xeno&apos;s printshop just got an upgrade on your Davao street.
      </Text>
      <PixelContinueButton label="CONTINUE" onPress={onContinue} />
    </View>
  );
}

function QuestCompleteBody({
  view,
  voucher,
  reduceMotion,
  onContinue,
  onOpenWallet,
}: {
  view: FoundingTesterView | null;
  voucher: api.HomeTesterVoucher | null;
  reduceMotion: boolean;
  onContinue: () => void;
  onOpenWallet: () => void;
}) {
  const colors = useThemeColors();
  const earned = view?.kind === "earned" ? view : null;
  const label = earned?.label ?? FOUNDING_TESTER_LABEL;
  const amount = voucher
    ? stubAmount(voucher.valueMinor)
    : earned?.reward
      ? stubAmount(earned.reward.valueMinor)
      : null;
  const expires = voucher?.expiresAt ?? earned?.reward?.expiresAt ?? null;
  const pendingNote = view?.kind === "missions" && view.complete ? completeLine(view) : null;

  return (
    <View className="items-center gap-4">
      <Text
        style={{
          fontFamily: fontFamily.pixel,
          fontSize: 16,
          lineHeight: 24,
          color: "#d4a017",
          textAlign: "center",
        }}
      >
        QUEST COMPLETE!
      </Text>

      {/* Five stars popping one by one */}
      <View className="flex-row items-center gap-2" testID="quest-complete-stars">
        {Array.from({ length: 5 }, (_, index) => (
          <PoppingStar key={index} earned delayMs={index * 150} pulse reduceMotion={reduceMotion} />
        ))}
      </View>

      {/* Xeno wearing crown (frame 0 of crown strip) */}
      <View style={{ width: 72, height: 90, overflow: "hidden" }}>
        <Image
          testID="quest-complete-xeno-crown"
          source={images.quest.xenoCrown}
          resizeMode="stretch"
          fadeDuration={0}
          style={[{ width: 144, height: 90 }, PIXEL_IMAGE_STYLE]}
        />
      </View>

      <Text className="text-center text-h3 text-text-primary">You&apos;re a {label}!</Text>

      {/* Both rewards */}
      <View className="w-full gap-2 rounded-card border border-outline bg-surface-variant p-3">
        <View className="flex-row items-center gap-2">
          <Award size={18} color={colors.brand} strokeWidth={2.25} />
          <Text className="flex-1 text-body font-bold text-text-primary">{label} label</Text>
        </View>
        <View className="flex-row items-start gap-2">
          <Ticket size={18} color={colors.brand} strokeWidth={2.25} style={{ marginTop: 2 }} />
          <Text className="flex-1 text-body text-text-secondary">
            {pendingNote
              ? pendingNote
              : earned?.rewardStatus === "existing_survey_reward"
                ? "Your earlier survey voucher counts as your reward."
                : earned?.rewardStatus === "voided"
                  ? "The label is yours to keep."
                  : amount
                    ? `${amount} voucher in your wallet${expires ? `, valid until ${exactTime(expires)}` : ""}.`
                    : `Voucher · valid ${FOUNDING_TESTER_REWARD_DAYS} days once GRIDGO adds it to your wallet.`}
          </Text>
        </View>
      </View>

      <View className="w-full gap-2">
        <PixelContinueButton label="CONTINUE" onPress={onContinue} />
        <Pressable
          onPress={onOpenWallet}
          accessibilityRole="button"
          className="gg-btn-secondary w-full"
          style={({ pressed }) => (pressed ? { opacity: 0.75 } : undefined)}
        >
          <Text className="text-button text-text-primary">See my vouchers</Text>
        </Pressable>
      </View>
    </View>
  );
}

function BonusBody({
  heading,
  subtitle,
  detail,
  sprite,
  spriteWidth,
  spriteHeight,
  onContinue,
}: {
  heading: string;
  subtitle: string;
  detail: string;
  sprite: number;
  spriteWidth: number;
  spriteHeight: number;
  onContinue: () => void;
}) {
  return (
    <View className="items-center gap-4">
      <Text
        style={{
          fontFamily: fontFamily.pixel,
          fontSize: 15,
          lineHeight: 22,
          color: "#d4a017",
          textAlign: "center",
        }}
      >
        {heading}
      </Text>
      <Image
        source={sprite}
        resizeMode="stretch"
        fadeDuration={0}
        style={[{ width: spriteWidth, height: spriteHeight }, PIXEL_IMAGE_STYLE]}
      />
      <View className="gap-1">
        <Text className="text-center text-body-lg font-bold text-text-primary">{subtitle}</Text>
        <Text className="text-center text-body text-text-secondary">{detail}</Text>
      </View>
      <PixelContinueButton label="CONTINUE" onPress={onContinue} />
    </View>
  );
}

function PoppingStar({
  earned,
  delayMs,
  pulse,
  reduceMotion,
}: {
  earned: boolean;
  delayMs: number;
  pulse: boolean;
  reduceMotion: boolean;
}) {
  const scale = useSharedValue(reduceMotion || !pulse ? 1 : 0.4);
  const opacity = useSharedValue(reduceMotion || !pulse ? 1 : 0);

  useEffect(() => {
    if (reduceMotion || !pulse) {
      scale.value = 1;
      opacity.value = 1;
      return;
    }
    opacity.value = withDelay(delayMs, withTiming(1, { duration: 160 }));
    scale.value = withDelay(
      delayMs,
      withSequence(
        withTiming(1.25, { duration: 160, easing: Easing.out(Easing.cubic) }),
        withTiming(1, { duration: 140, easing: Easing.inOut(Easing.quad) }),
      ),
    );
  }, [delayMs, opacity, pulse, reduceMotion, scale]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={animStyle}>
      <Star
        size={26}
        color={earned ? "#d4a017" : "#9e9e9e"}
        fill={earned ? "#ffde58" : "transparent"}
        strokeWidth={2}
      />
    </Animated.View>
  );
}

function PixelContinueButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      testID="quest-modal-continue"
      onPress={onPress}
      accessibilityRole="button"
      className="gg-btn-primary w-full border-2 border-action-yellow-on"
      style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
    >
      <Text style={{ fontFamily: fontFamily.pixel, fontSize: 11, lineHeight: 16, color: "#1a1a1a" }}>{label}</Text>
    </Pressable>
  );
}

/** The ? help modal explaining Xeno's Printshop Builder. */
export function QuestHelpModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const colors = useThemeColors();
  if (!open) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center bg-scrim px-5" style={{ paddingVertical: 24 }}>
        <View
          testID="quest-help-modal"
          className="w-full rounded-card border-2 border-text-primary bg-surface p-5"
          style={{ maxWidth: 360, maxHeight: "85%" }}
        >
          <View className="mb-3 flex-row items-center justify-between gap-2">
            <Text style={{ fontFamily: fontFamily.pixel, fontSize: 12, lineHeight: 18, color: colors.textPrimary, flex: 1 }}>
              HOW IT WORKS
            </Text>
            <Pressable
              testID="quest-help-close"
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close help"
              className="gg-touch items-center justify-center"
              style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
            >
              <X size={20} color={colors.textPrimary} strokeWidth={2.25} />
            </Pressable>
          </View>
          <ScrollView className="mb-4" showsVerticalScrollIndicator={false}>
            <View className="gap-3">
              <Text className="text-body text-text-primary">
                Finish all five Founding User steps on real GRIDGO orders to upgrade Xeno&apos;s Davao printshop from an empty lot to Stage 5.
              </Text>
              <Text className="text-body text-text-secondary">
                GRIDGO confirms every step automatically: starting an order, paying, opening tracking, receiving your prints, and answering the short survey.
              </Text>
              <Text className="text-body text-text-secondary">
                Completing all five earns your permanent Founding User label and a {FOUNDING_TESTER_REWARD_DAYS}-day voucher.
              </Text>
              <Text className="text-body text-text-secondary">
                Bonus items appear in the park once earned: a gold trophy when GRIDGO accepts a bug report, and a friend at a drafting table when someone signs up with your invite link.
              </Text>
              <Text className="text-caption text-text-muted">
                Tip: tap Xeno, the durian cart, or Mt. Apo on the street just for fun!
              </Text>
            </View>
          </ScrollView>
          <PixelContinueButton label="GOT IT" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
