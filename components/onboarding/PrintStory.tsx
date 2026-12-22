import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  cancelAnimation, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue,
  withSequence, withSpring, withTiming, type SharedValue,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

import { Skyline, Orbit } from "./Skyline";
import { StoryArt, type Scene } from "./StoryArt";
import { FoldedPaperButton } from "@/components/TabSticker";
import { colors } from "@/constants/theme";
import { onboardingSteps } from "@/data/onboarding";

type Motion = { scrollX: SharedValue<number>; width: number; active: number; reduced: boolean };
const last = onboardingSteps.length - 1;

function progress({ scrollX, width, active, reduced }: Motion) {
  "worklet";
  return reduced ? active : Math.max(0, Math.min(last, scrollX.get() / Math.max(width, 1)));
}

/** Slide and pivot the two prints together. Reversing a swipe unfolds them. */
function Print({ motion, scene, index }: { motion: Motion; scene: Scene; index: number }) {
  const style = useAnimatedStyle(() => {
    const offset = Math.max(-1, Math.min(1, progress(motion) - index));
    const away = Math.abs(offset);
    return {
      opacity: Math.min(1, (1 - away) * 2),
      transform: [
        { perspective: 760 },
        { translateX: -offset * 158 },
        { translateY: (scene === "tracking" ? -12 : 7) + away * 12 },
        { rotateY: `${offset * -84}deg` },
        { scale: 0.91 - away * 0.27 },
      ],
    };
  });
  return (
    <Animated.View style={[{ position: "absolute", width: 320, height: 276 }, style]}>
      <StoryArt scene={scene} />
    </Animated.View>
  );
}

export function PrintStory({ scrollX, width, height, active }: Omit<Motion, "reduced"> & { height: number }) {
  const reduced = useReducedMotion();
  const motion = { scrollX, width, active, reduced };
  const scale = Math.min(width / 320, height / 276, 1.5);
  const arrival = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (reduced) return;
    arrival.set(withSequence(withTiming(0.8, { duration: 240 }), withSpring(1, { damping: 9, stiffness: 105 })));
    return () => cancelAnimation(arrival);
  }, [arrival, reduced]);

  const backdrop = useAnimatedStyle(() => {
    const t = progress(motion);
    return { opacity: Math.min(1, last - t), transform: [{ translateX: width * (2 - t) * 0.075 }] };
  });
  const sun = useAnimatedStyle(() => {
    const t = progress(motion);
    return {
      opacity: interpolate(t, [2.3, 3, 4, last], [0, 1, 1, 0], "clamp"),
      transform: [{ translateX: 235 - 50 * t }, { translateY: 10 }],
    };
  });
  const stage = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - arrival.get()) * 36 }, { scale: scale * (0.85 + arrival.get() * 0.15) }],
  }));

  // Carry Home's + into the approval check as the first print turns.
  const badge = useAnimatedStyle(() => {
    const t = progress(motion);
    return {
      opacity: interpolate(t, [0, 1, 1.65], [1, 1, 0], "clamp"),
      transform: [
        { translateY: -Math.sin(t * Math.PI) * 44 },
        { scale: 0.9 + Math.sin(t * Math.PI) * 0.16 },
      ],
    };
  });
  const plus = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - progress(motion) * 2) }));
  const check = useAnimatedStyle(() => {
    const t = Math.min(1, progress(motion));
    return { opacity: t, borderRadius: 16 + 24 * t, transform: [{ rotate: `${(t-1)*45}deg` }] };
  });
  return (
    <View aria-hidden pointerEvents="none" className="absolute inset-x-0 top-0 items-center justify-center overflow-hidden" style={{ height }}>
      <Animated.View style={[{ position: "absolute", width: width * 1.5, height }, backdrop]}><Skyline /></Animated.View>
      <Animated.View style={[{ width: 320, height: 276 }, stage]}>
        <Animated.View style={[{ position: "absolute" }, sun]}><Orbit /></Animated.View>
        {onboardingSteps.map(({ id }, index) => id === "ranking" ? null : (
          <Print scene={id} index={index} key={id} motion={motion} />
        ))}
        <Animated.View style={[{ position: "absolute", left: 204, top: 162, width: 80, height: 80 }, badge]}>
          <Animated.View style={[{ position: "absolute", inset: 0 }, plus]}>
            <FoldedPaperButton expanded={false} />
          </Animated.View>
          <Animated.View style={[{
            position: "absolute", inset: 0, borderWidth: 4,
            backgroundColor: "#85DCC1", borderColor: colors.light.actionYellowOn,
          }, check]}>
            <Svg viewBox="0 0 72 72" width="100%" height="100%">
              <Path d="m18 36 12 12 24-25" fill="none" stroke={colors.light.actionYellowOn} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}
