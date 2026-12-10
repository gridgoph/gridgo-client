import { HelpCircle, Star } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Image, Platform, Text, View, type ImageStyle } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { Pressable } from "@/components/Pressable";
import { fontFamily } from "@/constants/fonts";
import { images, questStageImage, type QuestStageKey } from "@/constants/images";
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
};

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
}: QuestStreetProps) {
  const reduceMotion = useReducedMotion();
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
      style={{ width: sceneWidth, height: sceneHeight, overflow: "hidden", backgroundColor: "#78c6f2" }}
    >
      {/* Street stage background (stage0..stage5, exact 390x420 scaled) */}
      <Image
        testID={`quest-stage-${stage}`}
        source={questStageImage(stage)}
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
          <Text style={{ fontFamily: fontFamily.pixel, fontSize: Math.max(10, Math.round(12 * scale)), color: "#e53935" }}>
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
            backgroundColor: "#ffde58",
            borderColor: "#1a1a1a",
            borderWidth: 2,
            paddingHorizontal: 6,
            paddingVertical: 3,
          }}
        >
          <Text style={{ fontFamily: fontFamily.pixel, fontSize: Math.max(7, Math.round(8 * scale)), color: "#1a1a1a" }}>
            {comboBadge}
          </Text>
        </View>
      ) : null}

      {/* Speech bubble at (176, 154), 206 x 44, white fill, black border, tail to Xeno */}
      <View
        testID="quest-speech-bubble"
        pointerEvents="none"
        style={{
          position: "absolute",
          left: Math.round(BUBBLE_BOX.left * scale),
          top: Math.round(BUBBLE_BOX.top * scale),
          width: Math.round(BUBBLE_BOX.width * scale),
          minHeight: Math.round(BUBBLE_BOX.height * scale),
          backgroundColor: "#ffffff",
          borderColor: "#1a1a1a",
          borderWidth: 2,
          paddingHorizontal: Math.max(6, Math.round(8 * scale)),
          paddingVertical: Math.max(4, Math.round(5 * scale)),
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Text
          testID="quest-speech-text"
          style={{
            fontFamily: fontFamily.pixel,
            fontSize: Math.max(7, Math.round(8 * scale)),
            lineHeight: Math.max(11, Math.round(12 * scale)),
            color: "#1a1a1a",
            textAlign: "center",
          }}
        >
          {activeBubbleText}
        </Text>
        {/* Pixel speech tail pointing toward Xeno */}
        <View
          style={{
            position: "absolute",
            bottom: -7,
            left: Math.round(84 * scale),
            width: 10,
            height: 7,
            backgroundColor: "#ffffff",
            borderLeftWidth: 2,
            borderBottomWidth: 2,
            borderRightWidth: 2,
            borderColor: "#1a1a1a",
          }}
        />
      </View>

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
        style={[{ position: "absolute", inset: 0, backgroundColor: "#ffffff" }, flashStyle]}
      />

      {/* HUD bar: STAGE 1 | stars done out of 5 | ? help button */}
      <View
        testID="quest-hud"
        style={{
          position: "absolute",
          top: 8,
          left: 10,
          right: 10,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <View
          style={{
            backgroundColor: "rgba(26, 26, 26, 0.88)",
            borderColor: "#ffde58",
            borderWidth: 2,
            paddingHorizontal: 10,
            paddingVertical: 6,
          }}
        >
          <Text style={{ fontFamily: fontFamily.pixel, fontSize: 10, lineHeight: 14, color: "#ffde58" }}>
            {STREET_HUD_STAGE}
          </Text>
        </View>

        <View
          accessible
          accessibilityLabel={`${doneCount} of ${totalSteps} stars done`}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            backgroundColor: "rgba(26, 26, 26, 0.88)",
            borderColor: "#ffffff",
            borderWidth: 2,
            paddingHorizontal: 8,
            paddingVertical: 5,
          }}
        >
          {Array.from({ length: totalSteps }, (_, index) => {
            const earned = index < doneCount;
            return (
              <Star
                key={index}
                size={13}
                color={earned ? "#ffde58" : "#808080"}
                fill={earned ? "#ffde58" : "transparent"}
                strokeWidth={2.25}
              />
            );
          })}
          <Text style={{ fontFamily: fontFamily.pixel, fontSize: 9, lineHeight: 12, color: "#ffffff", marginLeft: 4 }}>
            {doneCount}/{totalSteps}
          </Text>
        </View>

        <Pressable
          testID="quest-help-button"
          onPress={onHelp}
          accessibilityRole="button"
          accessibilityLabel="How Xeno's Printshop Builder works"
          style={({ pressed }) => ({
            minWidth: 44,
            minHeight: 44,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.75 : 1,
          })}
        >
          <View
            style={{
              width: 32,
              height: 32,
              backgroundColor: "rgba(26, 26, 26, 0.88)",
              borderColor: "#ffffff",
              borderWidth: 2,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <HelpCircle size={16} color="#ffde58" strokeWidth={2.25} />
          </View>
        </Pressable>
      </View>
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
