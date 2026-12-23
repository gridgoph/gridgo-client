import { useEffect, useRef, useState } from "react";
import { Image, Platform, Text, View, type ImageStyle } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { Pressable } from "@/components/Pressable";
import { PixelPanel, PixelStar, PixelText, QuestLabel } from "@/components/quest/QuestKit";
import { fontFamily } from "@/constants/fonts";
import { images, type QuestStageKey } from "@/constants/images";
import { questColors } from "@/constants/theme";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import {
  BUBBLE_BOX,
  DURIAN_HOTSPOT,
  DURIAN_TAP_LINE,
  FRIEND_BOX,
  JEEPNEY_BOX,
  MT_APO_HOTSPOT,
  MT_APO_TAP_LINE,
  QUEST_WALKERS,
  STREET_HUD_STAGE,
  STREET_WIDTH,
  TRICYCLE_BOX,
  TROPHY_BOX,
  XENO_BOX,
  streetMetrics,
  xenoTapOutcome,
  type WalkerSpec,
} from "@/lib/foundingQuest";

type PixelImageStyle = ImageStyle & { imageRendering?: "pixelated" };

const PIXEL_IMAGE_STYLE: PixelImageStyle = Platform.OS === "web" ? { imageRendering: "pixelated" } : {};

export type QuestStreetProps = {
  /** Container width in logical px (e.g. window width). */
  width: number;
  /** Street stage 0..5 driven by GRIDGO's confirmed step count. */
  stage: QuestStageKey;
  /** Confirmed steps out of 5, shown in the HUD star counter. */
  doneCount: number;
  /** Total steps (5). */
  totalSteps: number;
  /** Whether Quest complete is reached (Xeno wears the crown strip). */
  crowned: boolean;
  /** Three rotating speech-bubble lines (3 s each). */
  bubbleLines: readonly [string, string, string];
  /** Show the gold trophy at (24, 375) only once earned. */
  hasBugTrophy: boolean;
  /** Show the friend at a drafting table at (288, 381) only once earned. */
  hasFriendBonus: boolean;
  /** Triggers the brief white flash on stage upgrade (skipped under reduced motion). */
  flashKey: number;
  /** Opens the ? help modal. */
  onHelp: () => void;
  /** Quest complete (screen G): the QUEST COMPLETE! banner replaces the HUD, with confetti. */
  questComplete?: boolean;
  /** Another screen covers this one: every loop stops and the street holds still. */
  paused?: boolean;
};

/** The HUD's dark counter: the report's panel grey on its black bevel, in both themes (it sits on the sky). */
const HUD_DARK = questColors.hudDark;
const HUD_DARK_BEVEL = questColors.hudDarkBevel;

/**
 * The 8-bit Davao street scene (390 x 420 coordinate space scaled to screen
 * width) with HUD, Xeno 2-frame strip, speech bubble, jeepney, tricycle, five
 * walkers, optional park bonuses, and tap-to-play interactions.
 *
 * All motion uses transform and opacity only; reduced motion holds a still
 * street at rest.
 */
export function QuestStreet({
  width,
  stage,
  doneCount,
  totalSteps,
  crowned,
  bubbleLines,
  hasBugTrophy,
  hasFriendBonus,
  flashKey,
  onHelp,
  questComplete = false,
  paused = false,
}: QuestStreetProps) {
  // Still under reduced motion, and while a pushed screen covers the quest.
  const reduceMotion = useReducedMotion() || paused;
  const { width: sceneWidth, height: sceneHeight, scale } = streetMetrics(width);

  // Speech bubble rotation index (3 s cycle).
  const [bubbleIndex, setBubbleIndex] = useState(0);

  // Fun-only tap-to-play state (in memory only, never saved, earns nothing).
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [tapLine, setTapLine] = useState<string | null>(null);
  const [comboBadge, setComboBadge] = useState<string | null>(null);
  const [plusOneKey, setPlusOneKey] = useState(0);

  // UI-thread shared values (zero JS re-renders for sprite frames, jump, +1, and upgrade flash).
  const xenoFrame = useSharedValue(0);
  const walkerFrame = useSharedValue(0);
  const xenoJumpY = useSharedValue(0);
  const xenoTilt = useSharedValue(0);
  const plusOneProgress = useSharedValue(0);
  const flashOpacity = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(xenoFrame);
    cancelAnimation(walkerFrame);
    if (reduceMotion) {
      xenoFrame.value = 0;
      walkerFrame.value = 0;
      return;
    }
    xenoFrame.value = 0;
    xenoFrame.value = withRepeat(
      withSequence(
        withTiming(0, { duration: XENO_BOX.frameMs }),
        withTiming(1, { duration: 0 }),
        withTiming(1, { duration: XENO_BOX.frameMs }),
        withTiming(0, { duration: 0 }),
      ),
      -1,
      false,
    );
    walkerFrame.value = 0;
    walkerFrame.value = withRepeat(
      withSequence(
        withTiming(0, { duration: QUEST_WALKERS[0].legMs }),
        withTiming(1, { duration: 0 }),
        withTiming(1, { duration: QUEST_WALKERS[0].legMs }),
        withTiming(0, { duration: 0 }),
      ),
      -1,
      false,
    );
    return () => {
      cancelAnimation(xenoFrame);
      cancelAnimation(walkerFrame);
    };
  }, [reduceMotion, walkerFrame, xenoFrame]);

  useEffect(() => {
    if (reduceMotion) return;
    const bubbleTimer = setInterval(() => setBubbleIndex((i) => (i + 1) % bubbleLines.length), BUBBLE_BOX.cycleMs);
    return () => clearInterval(bubbleTimer);
  }, [bubbleLines.length, reduceMotion]);

  useEffect(() => {
    return () => {
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    };
  }, []);

  // White flash overlay when a confirmed step upgrades the street stage.
  useEffect(() => {
    if (flashKey <= 0 || reduceMotion) return;
    flashOpacity.value = withSequence(
      withTiming(0.92, { duration: 120, easing: Easing.out(Easing.quad) }),
      withTiming(0, { duration: 360, easing: Easing.out(Easing.quad) }),
    );
  }, [flashKey, flashOpacity, reduceMotion]);

  const showTempLine = (line: string, badge: string | null = null) => {
    setTapLine(line);
    setComboBadge(badge);
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    tapTimerRef.current = setTimeout(() => {
      setTapLine(null);
      setComboBadge(null);
    }, BUBBLE_BOX.tapDurationMs);
  };

  const handleTapXeno = () => {
    tapCountRef.current += 1;
    const outcome = xenoTapOutcome(tapCountRef.current);
    showTempLine(outcome.line, outcome.badge);
    setPlusOneKey((k) => k + 1);

    if (!reduceMotion) {
      if (outcome.combo) {
        xenoJumpY.value = withSequence(
          withTiming(-12 * scale, { duration: 110 }),
          withTiming(0, { duration: 110 }),
          withTiming(-10 * scale, { duration: 110 }),
          withTiming(0, { duration: 110 }),
        );
        xenoTilt.value = withSequence(
          withTiming(-8, { duration: 90 }),
          withTiming(8, { duration: 120 }),
          withTiming(-6, { duration: 120 }),
          withTiming(0, { duration: 90 }),
        );
      } else {
        xenoJumpY.value = withSequence(
          withTiming(-10 * scale, { duration: 120, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 140, easing: Easing.in(Easing.quad) }),
        );
      }
      plusOneProgress.value = 0;
      plusOneProgress.value = withTiming(1, { duration: 650, easing: Easing.out(Easing.quad) });
    }
  };

  const xenoAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: xenoJumpY.value }, { rotate: `${xenoTilt.value}deg` }],
  }));

  const plusOneStyle = useAnimatedStyle(() => ({
    opacity: plusOneProgress.value <= 0 || plusOneProgress.value >= 1 ? 0 : 1 - plusOneProgress.value,
    transform: [{ translateY: -26 * scale * plusOneProgress.value }],
  }));

  const flashStyle = useAnimatedStyle(() => ({
    opacity: flashOpacity.value,
  }));

  const activeBubbleText = tapLine ?? bubbleLines[bubbleIndex % bubbleLines.length];
  const xenoW = Math.round(XENO_BOX.width * scale);
  const xenoH = Math.round(XENO_BOX.height * scale);
  const xenoStripW = Math.round(XENO_BOX.stripWidth * scale);

  const xenoStripStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: xenoFrame.value >= 0.5 ? -xenoW : 0 }],
  }));

  return (
    <View
      testID="quest-street"
      style={{ width: sceneWidth, height: sceneHeight, overflow: "hidden", backgroundColor: questColors.sky }}
    >
      {/* Street stage background (stage0..stage5, exact 390x420 scaled) */}
      <Image
        testID={`quest-stage-${stage}`}
        source={images.quest.stages[stage]}
        resizeMode="stretch"
        fadeDuration={0}
        accessibilityLabel={`Xeno's printshop street, stage ${stage} of 5`}
        style={[{ width: sceneWidth, height: sceneHeight }, PIXEL_IMAGE_STYLE]}
      />

      {/* Tap-to-play hotspot: Mt. Apo */}
      <Pressable
        testID="quest-hotspot-mt-apo"
        onPress={() => showTempLine(MT_APO_TAP_LINE)}
        accessibilityRole="button"
        accessibilityLabel="Mt. Apo"
        style={{
          position: "absolute",
          left: Math.round(MT_APO_HOTSPOT.left * scale),
          top: Math.round(MT_APO_HOTSPOT.top * scale),
          width: Math.round(MT_APO_HOTSPOT.width * scale),
          height: Math.round(MT_APO_HOTSPOT.height * scale),
        }}
      />

      {/* Tap-to-play hotspot: Durian cart */}
      <Pressable
        testID="quest-hotspot-durian"
        onPress={() => showTempLine(DURIAN_TAP_LINE)}
        accessibilityRole="button"
        accessibilityLabel="Durian cart"
        style={{
          position: "absolute",
          left: Math.round(DURIAN_HOTSPOT.left * scale),
          top: Math.round(DURIAN_HOTSPOT.top * scale),
          width: Math.round(DURIAN_HOTSPOT.width * scale),
          height: Math.round(DURIAN_HOTSPOT.height * scale),
        }}
      />

      {/* Sidewalk walkers (w1, w2, w5 at top 276) */}
      {QUEST_WALKERS.filter((w) => w.lane === "sidewalk").map((walker) => (
        <StreetWalker key={walker.id} walker={walker} scale={scale} frame={walkerFrame} reduceMotion={reduceMotion} />
      ))}

      {/* Xeno sprite (246, 231, 48x60; crown strip on Quest complete) */}
      <Pressable
        testID="quest-xeno-tap"
        onPress={handleTapXeno}
        accessibilityRole="button"
        accessibilityLabel={crowned ? "Xeno wearing a crown. Tap to say hello" : "Xeno. Tap to say hello"}
        style={{
          position: "absolute",
          left: Math.round(XENO_BOX.left * scale),
          top: Math.round(XENO_BOX.top * scale),
          width: Math.max(44, xenoW),
          height: Math.max(44, xenoH),
        }}
      >
        <Animated.View style={[{ width: xenoW, height: xenoH, overflow: "hidden" }, xenoAnimatedStyle]}>
          <Animated.View style={[{ width: xenoStripW, height: xenoH }, xenoStripStyle]}>
            <Image
              testID={crowned ? "quest-xeno-crown" : "quest-xeno-normal"}
              source={crowned ? images.quest.xenoCrown : images.quest.xeno}
              resizeMode="stretch"
              fadeDuration={0}
              style={[{ width: xenoStripW, height: xenoH }, PIXEL_IMAGE_STYLE]}
            />
          </Animated.View>
        </Animated.View>
      </Pressable>

      {/* Floating red +1 on Xeno tap */}
      {plusOneKey > 0 ? (
        <Animated.View
          pointerEvents="none"
          testID="quest-xeno-plus-one"
          style={[
            {
              position: "absolute",
              left: Math.round((XENO_BOX.left + 14) * scale),
              top: Math.round((XENO_BOX.top - 10) * scale),
            },
            plusOneStyle,
          ]}
        >
          <Text style={{ fontFamily: fontFamily.pixel, fontSize: Math.max(10, Math.round(12 * scale)), color: questColors.tapRed }}>
            +1
          </Text>
        </Animated.View>
      ) : null}

      {/* COMBO x10 badge on every 10th tap */}
      {comboBadge ? (
        <View
          pointerEvents="none"
          testID="quest-combo-badge"
          style={{
            position: "absolute",
            left: Math.round((XENO_BOX.left - 36) * scale),
            top: Math.round((XENO_BOX.top - 22) * scale),
            backgroundColor: questColors.yellow,
            borderColor: questColors.ink,
            borderWidth: 2,
            paddingHorizontal: 6,
            paddingVertical: 3,
          }}
        >
          <Text style={{ fontFamily: fontFamily.pixel, fontSize: Math.max(7, Math.round(8 * scale)), color: questColors.ink }}>
            {comboBadge}
          </Text>
        </View>
      ) : null}

      {/* Speech bubble at (176, 154): 206 x 44 inside a 3 px outline, tail stepping down to Xeno */}
      <View
        testID="quest-speech-bubble"
        pointerEvents="none"
        style={{
          position: "absolute",
          left: Math.round(BUBBLE_BOX.left * scale),
          top: Math.round(BUBBLE_BOX.top * scale),
          width: Math.round((BUBBLE_BOX.width + BUBBLE_BOX.line * 2) * scale),
          height: Math.round((BUBBLE_BOX.height + BUBBLE_BOX.line * 2) * scale),
          backgroundColor: questColors.white,
          borderColor: questColors.ink,
          borderWidth: BUBBLE_BOX.line * scale,
          borderRadius: 4 * scale,
          paddingHorizontal: 3 * scale,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Text
          testID="quest-speech-text"
          numberOfLines={2}
          style={{
            fontFamily: fontFamily.pixel,
            fontSize: Math.max(5, 6 * scale),
            lineHeight: Math.max(9, Math.round(10 * scale)),
            color: questColors.ink,
            textAlign: "center",
          }}
        >
          {activeBubbleText}
        </Text>
      </View>
      <BubbleTail scale={scale} />

      {/* Road vehicles: Jeepney (top 300, L->R, 9 s) and Tricycle (top 312, R->L, 7 s) */}
      <StreetVehicle
        source={images.quest.jeepney}
        top={JEEPNEY_BOX.top}
        width={JEEPNEY_BOX.width}
        height={JEEPNEY_BOX.height}
        durationMs={JEEPNEY_BOX.durationMs}
        direction="right"
        scale={scale}
        reduceMotion={reduceMotion}
        stillX={24}
      />
      <StreetVehicle
        source={images.quest.tricycle}
        top={TRICYCLE_BOX.top}
        width={TRICYCLE_BOX.width}
        height={TRICYCLE_BOX.height}
        durationMs={TRICYCLE_BOX.durationMs}
        direction="left"
        scale={scale}
        reduceMotion={reduceMotion}
        stillX={288}
      />

      {/* Park bonus items (rendered ONLY once earned) */}
      {hasBugTrophy ? (
        <Image
          testID="quest-bonus-trophy"
          source={images.quest.trophy}
          resizeMode="stretch"
          fadeDuration={0}
          accessibilityLabel="Gold bug-squashed trophy in the park"
          style={[
            {
              position: "absolute",
              left: Math.round(TROPHY_BOX.left * scale),
              top: Math.round(TROPHY_BOX.top * scale),
              width: Math.round(TROPHY_BOX.width * scale),
              height: Math.round(TROPHY_BOX.height * scale),
            },
            PIXEL_IMAGE_STYLE,
          ]}
        />
      ) : null}

      {hasFriendBonus ? (
        <Image
          testID="quest-bonus-friend"
          source={images.quest.friend}
          resizeMode="stretch"
          fadeDuration={0}
          accessibilityLabel="Invited friend at a drafting table in the park"
          style={[
            {
              position: "absolute",
              left: Math.round(FRIEND_BOX.left * scale),
              top: Math.round(FRIEND_BOX.top * scale),
              width: Math.round(FRIEND_BOX.width * scale),
              height: Math.round(FRIEND_BOX.height * scale),
            },
            PIXEL_IMAGE_STYLE,
          ]}
        />
      ) : null}

      {/* Park walkers (w3, w4 at top 384) */}
      {QUEST_WALKERS.filter((w) => w.lane === "park").map((walker) => (
        <StreetWalker key={walker.id} walker={walker} scale={scale} frame={walkerFrame} reduceMotion={reduceMotion} />
      ))}

      {/* Street upgrade white flash overlay */}
      <Animated.View
        pointerEvents="none"
        style={[{ position: "absolute", inset: 0, backgroundColor: questColors.white }, flashStyle]}
      />

      {questComplete ? (
        /* Quest complete: the banner takes the HUD's place (67, 14, 256 x 48 with a 5 px drop). */
        <PixelPanel
          fillHeight
          testID="quest-complete-banner"
          fill={questColors.yellow}
          line={questColors.ink}
          lineWidth={4 * scale}
          drop={questColors.yellowDrop}
          dropHeight={5 * scale}
          radius={4 * scale}
          style={{ position: "absolute", left: 67 * scale, top: 14 * scale, width: 256 * scale, height: 48 * scale }}
        >
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <PixelText numberOfLines={1} adjustsFontSizeToFit style={{ maxWidth: "94%" }} size={Math.round(13 * scale)} color={questColors.yellowOn}>
              QUEST COMPLETE!
            </PixelText>
          </View>
        </PixelPanel>
      ) : (
        <>
          {/* Grow across the sky while keeping the help target clear. */}
          <View style={{ position: "absolute", left: 10 * scale, right: 66 * scale, top: 13 * scale, flexDirection: "row", gap: 8 * scale }}>
            <PixelPanel
              fillHeight
              testID="quest-hud"
              fill={questColors.yellow}
              line={questColors.ink}
              bevel={questColors.yellowBevel}
              bevelHeight={4 * scale}
              radius={6 * scale}
              style={{ minWidth: 72 * scale, flexShrink: 1 }}
            >
              <View style={{ flexGrow: 1, minHeight: 40 * scale - 6, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, paddingTop: 4, paddingBottom: 7 }}>
                <QuestLabel fit bold color={questColors.yellowOn}>{STREET_HUD_STAGE}</QuestLabel>
              </View>
            </PixelPanel>
            <View accessible accessibilityLabel={`${doneCount} of ${totalSteps} stars done`} style={{ minWidth: 64 * scale }}>
              <PixelPanel fillHeight fill={HUD_DARK} line={questColors.ink} bevel={HUD_DARK_BEVEL} bevelHeight={4 * scale} radius={6 * scale} style={{ flexGrow: 1 }}>
                <View style={{ flexGrow: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 * scale, paddingHorizontal: 7, paddingTop: 4, paddingBottom: 7 }}>
                  <PixelStar cell={2 * scale} color={questColors.yellow} />
                  <QuestLabel bold color={questColors.yellow}>{doneCount}/{totalSteps}</QuestLabel>
                </View>
              </PixelPanel>
            </View>
          </View>
          <Pressable
            testID="quest-help-button"
            onPress={onHelp}
            accessibilityRole="button"
            accessibilityLabel="How Xeno's Printshop Builder works"
            hitSlop={7}
            style={({ pressed }) => ({
              position: "absolute",
              left: 334 * scale,
              top: 10 * scale,
              width: 46 * scale,
              height: 46 * scale,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            <PixelPanel fillHeight fill={questColors.red} line={questColors.ink} bevel={questColors.redBevel} bevelHeight={5 * scale} radius={6 * scale} style={{ flex: 1 }}>
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 4 * scale }}>
                <PixelText numberOfLines={1} adjustsFontSizeToFit size={Math.round(10 * scale)} color={questColors.white}>
                  ?
                </PixelText>
              </View>
            </PixelPanel>
          </Pressable>
        </>
      )}

      {questComplete ? <Confetti scale={scale} reduceMotion={reduceMotion} /> : null}
    </View>
  );
}

function StreetVehicle({
  source,
  top,
  width,
  height,
  durationMs,
  direction,
  scale,
  reduceMotion,
  stillX,
}: {
  source: number;
  top: number;
  width: number;
  height: number;
  durationMs: number;
  direction: "right" | "left";
  scale: number;
  reduceMotion: boolean;
  stillX: number;
}) {
  const scaledW = Math.round(width * scale);
  const scaledH = Math.round(height * scale);
  const startX = direction === "right" ? -scaledW : Math.round(STREET_WIDTH * scale);
  const endX = direction === "right" ? Math.round(STREET_WIDTH * scale) : -scaledW;
  const x = useSharedValue(reduceMotion ? Math.round(stillX * scale) : startX);

  useEffect(() => {
    cancelAnimation(x);
    if (reduceMotion) {
      x.value = Math.round(stillX * scale);
      return;
    }
    x.value = startX;
    x.value = withRepeat(withTiming(endX, { duration: durationMs, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(x);
  }, [durationMs, endX, reduceMotion, scale, startX, stillX, x]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: 0,
          top: Math.round(top * scale),
          width: scaledW,
          height: scaledH,
        },
        animStyle,
      ]}
    >
      <Image source={source} resizeMode="stretch" fadeDuration={0} style={[{ width: scaledW, height: scaledH }, PIXEL_IMAGE_STYLE]} />
    </Animated.View>
  );
}

function StreetWalker({
  walker,
  scale,
  frame,
  reduceMotion,
}: {
  walker: WalkerSpec;
  scale: number;
  frame: SharedValue<number>;
  reduceMotion: boolean;
}) {
  const scaledW = Math.round(walker.width * scale);
  const scaledH = Math.round(walker.height * scale);
  const stripW = Math.round(walker.stripWidth * scale);
  const minX = -scaledW;
  const maxX = Math.round(STREET_WIDTH * scale);
  const stillX = Math.round(walker.initialProgress * (STREET_WIDTH - walker.width) * scale);

  const startX = walker.direction === "right" ? minX : maxX;
  const endX = walker.direction === "right" ? maxX : minX;
  const x = useSharedValue(reduceMotion ? stillX : startX);

  useEffect(() => {
    cancelAnimation(x);
    if (reduceMotion) {
      x.value = stillX;
      return;
    }
    x.value = stillX;
    // Walk to edge first, then loop continuously across the street.
    const remaining = Math.abs(endX - stillX) / Math.max(1, Math.abs(endX - startX));
    x.value = withSequence(
      withTiming(endX, { duration: Math.max(500, Math.round(walker.durationMs * remaining)), easing: Easing.linear }),
      withRepeat(
        withSequence(
          withTiming(startX, { duration: 0 }),
          withTiming(endX, { duration: walker.durationMs, easing: Easing.linear }),
        ),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(x);
  }, [endX, reduceMotion, startX, stillX, walker.durationMs, x]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { scaleX: walker.direction === "left" ? -1 : 1 }],
  }));

  const stripStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: frame.value >= 0.5 ? -scaledW : 0 }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: 0,
          top: Math.round(walker.top * scale),
          width: scaledW,
          height: scaledH,
          overflow: "hidden",
        },
        animStyle,
      ]}
    >
      <Animated.View style={[{ width: stripW, height: scaledH }, stripStyle]}>
        <Image
          source={images.quest.walkers[walker.id]}
          resizeMode="stretch"
          fadeDuration={0}
          style={[{ width: stripW, height: scaledH }, PIXEL_IMAGE_STYLE]}
        />
      </Animated.View>
    </Animated.View>
  );
}

/**
 * The bubble's tail in 3 px steps, under the bubble at x 264, pointing down at
 * Xeno's head:
 *   B W W W B
 *   B W W B
 *     B W B
 *       B
 */
const TAIL_CELLS: readonly (readonly [number, number, "B" | "W"])[] = [
  [0, 0, "B"], [1, 0, "W"], [2, 0, "W"], [3, 0, "W"], [4, 0, "B"],
  [0, 1, "B"], [1, 1, "W"], [2, 1, "W"], [3, 1, "B"],
  [1, 2, "B"], [2, 2, "W"], [3, 2, "B"],
  [2, 3, "B"],
];

function BubbleTail({ scale }: { scale: number }) {
  const cell = 3 * scale;
  const left = 264 * scale;
  const top = (BUBBLE_BOX.top + BUBBLE_BOX.height + BUBBLE_BOX.line * 2 - BUBBLE_BOX.line) * scale;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left, top, width: cell * 5, height: cell * 4 }}>
      {TAIL_CELLS.map(([x, y, ink]) => (
        <View
          key={`${x}-${y}`}
          style={{
            position: "absolute",
            left: x * cell,
            top: y * cell,
            width: cell,
            height: cell,
            backgroundColor: ink === "B" ? questColors.ink : questColors.white,
          }}
        />
      ))}
    </View>
  );
}

/** Quest complete's confetti: a few squares that fall once; reduce motion leaves them where the report draws them. */
const CONFETTI: readonly { left: number; top: number; color: string; delay: number }[] = [
  { left: 213, top: 4, color: questColors.confettiPurple, delay: 0 },
  { left: 18, top: 296, color: questColors.yellow, delay: 240 },
  { left: 96, top: 298, color: questColors.confettiGreen, delay: 120 },
  { left: 170, top: 298, color: questColors.white, delay: 360 },
  { left: 282, top: 260, color: questColors.confettiGreen, delay: 480 },
];

function Confetti({ scale, reduceMotion }: { scale: number; reduceMotion: boolean }) {
  return (
    <>
      {CONFETTI.map((bit, index) => (
        <ConfettiBit key={index} bit={bit} scale={scale} reduceMotion={reduceMotion} />
      ))}
    </>
  );
}

function ConfettiBit({
  bit,
  scale,
  reduceMotion,
}: {
  bit: (typeof CONFETTI)[number];
  scale: number;
  reduceMotion: boolean;
}) {
  const fall = useSharedValue(reduceMotion ? 0 : -1);
  useEffect(() => {
    if (reduceMotion) {
      fall.value = 0;
      return;
    }
    fall.value = -1;
    fall.value = withDelay(bit.delay, withTiming(0, { duration: 900, easing: Easing.out(Easing.quad) }));
  }, [bit.delay, fall, reduceMotion]);
  const style = useAnimatedStyle(() => ({
    opacity: fall.value <= -1 ? 0 : 1,
    transform: [{ translateY: fall.value * 120 * scale }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: "absolute", left: bit.left * scale, top: bit.top * scale, width: 6 * scale, height: 6 * scale, backgroundColor: bit.color },
        style,
      ]}
    />
  );
}
