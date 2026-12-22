import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  cancelAnimation, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withSequence, withSpring, withTiming, type SharedValue,
} from "react-native-reanimated";

import { Skyline, Orbit } from "./Skyline";
import { StoryArt, type Scene } from "./StoryArt";
import { Xeno } from "./Xeno";

const scenes: Scene[] = ["tracking", "notifications", "escrow", "quality", "scheduling"];
const stops = [0, 1, 2, 3, 4, 5];
type Motion = { scrollX: SharedValue<number>; width: number; active: number; reduced: boolean };

function progress({ scrollX, width, active, reduced }: Motion) {
  "worklet";
  return reduced ? active : Math.max(0, Math.min(5, scrollX.get() / Math.max(width, 1)));
}

// The first print is a map under Xeno's feet. Subsequent prints float over
// alternating hands. Translation and rotation unwind on a reverse swipe.
function Print({ motion, scene, index }: { motion: Motion; scene: Scene; index: number }) {
  const style = useAnimatedStyle(() => {
    const offset = Math.max(-1, Math.min(1, progress(motion) - index));
    const away = Math.abs(offset);
    return {
      opacity: Math.max(0, 1 - away * 1.7),
      transform: [
        { translateX: (index === 0 ? 0 : index % 2 ? 74 : -74) - offset * 100 },
        { translateY: (index === 0 ? 33 : 43) + away * 36 },
        { scale: (index === 0 ? 0.91 : 0.59) * (1 - away * 0.45) },
        { rotate: `${offset * -25}deg` },
      ],
    };
  });
  return (
    <Animated.View style={[{ position: "absolute", width: 320, height: 276 }, style]}>
      <StoryArt scene={scene} />
    </Animated.View>
  );
}

export function PrintStory({ scrollX, width, height, active, greeting }: Omit<Motion, "reduced"> & { height: number; greeting: number }) {
  const reduced = useReducedMotion();
  const motion = { scrollX, width, active, reduced };
  const scale = Math.min(width / 320, height / 276, 1.5);
  const wave = useSharedValue(0);
  const blink = useSharedValue(1);
  const lift = useSharedValue(0);

  useEffect(() => {
    if (reduced || active === scenes.length) return;
    lift.set(withSequence(withTiming(1, { duration: 220 }), withSpring(0, { damping: 9, stiffness: 95 })));
    wave.set(withSequence(
      withTiming(1, { duration: 260 }), withTiming(0.56, { duration: 175 }),
      withTiming(1, { duration: 175 }), withSpring(0, { damping: 13, stiffness: 100 }),
    ));
    blink.set(withDelay(560, withSequence(withTiming(0.05, { duration: 80 }), withTiming(1, { duration: 120 }))));
    return () => {
      for (const value of [wave, lift, blink]) cancelAnimation(value);
      wave.set(0);
      lift.set(0);
      blink.set(1);
    };
  }, [active, greeting, reduced, wave, lift, blink]);

  const backdrop = useAnimatedStyle(() => {
    const t = progress(motion);
    return { opacity: Math.min(1, 5 - t), transform: [{ translateX: width * (2 - t) * 0.075 }] };
  });
  const sun = useAnimatedStyle(() => {
    const t = progress(motion);
    return { opacity: Math.min(1, 5 - t), transform: [{ translateX: interpolate(t, stops, [21, 204, 48, 204, 48, 130]) }, { translateY: 31 - Math.sin(t * Math.PI) ** 2 * 24 }] };
  });
  const robot = useAnimatedStyle(() => {
    const t = progress(motion);
    return {
      opacity: Math.min(1, (5 - t) * 1.5),
      transform: [
        { translateX: interpolate(t, stops, [18, -58, 58, -58, 58, 0]) },
        { translateY: interpolate(t, stops, [-21, -6, -6, -6, -6, -67]) - Math.sin(t * Math.PI) ** 2 * 21 - lift.get() * 12 },
        { scale: interpolate(t, stops, [0.9, 0.93, 0.93, 0.93, 0.93, 0.35]) },
      ],
    };
  });
  const head = useAnimatedStyle(() => ({
    transform: [{ rotate: `${interpolate(progress(motion), stops, [-7, 9, -9, 9, -9, 0]) - lift.get() * 6}deg` }],
  }));
  const eyes = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(progress(motion), stops, [0, 7, -7, 7, -7, 0]) },
      { scaleY: blink.get() },
    ],
  }));
  const leftArm = useAnimatedStyle(() => ({
    transform: [{ rotate: `${interpolate(progress(motion), stops, [14, 18, 83, 18, 83, 0]) + interpolate(progress(motion), stops, [116, 104, 0, 104, 0, 0]) * wave.get()}deg` }],
  }));
  const rightArm = useAnimatedStyle(() => ({
    transform: [{ rotate: `${interpolate(progress(motion), stops, [-52, -83, -18, -83, -18, 0]) - interpolate(progress(motion), stops, [20, 0, 104, 0, 104, 0]) * wave.get()}deg` }],
  }));
  return (
    <View aria-hidden pointerEvents="none" className="absolute inset-x-0 top-0 items-center justify-center overflow-hidden" style={{ height }}>
      <Animated.View style={[{ position: "absolute", width: width * 1.5, height }, backdrop]}>
        <Skyline />
      </Animated.View>
      <View style={{ width: 320, height: 276, transform: [{ scale }] }}>
        <Animated.View style={[{ position: "absolute" }, sun]}><Orbit /></Animated.View>
        <Print scene="tracking" index={0} motion={motion} />
        <Animated.View style={[{ position: "absolute", left: 80, top: 37, width: 160, height: 202 }, robot]}>
          <Xeno part="body" />
          {[leftArm, rightArm].map((gesture, i) => (
            <Animated.View key={i} style={[{
              position: "absolute", left: i ? 112 : 17, top: 105, width: 31, height: 69, transformOrigin: [15.5, 15, 0],
            }, gesture]}>
              <Xeno part="arm" />
            </Animated.View>
          ))}
          <Animated.View style={[{ position: "absolute", top: 0, width: 160, height: 106 }, head]}>
            <Xeno part="head" />
            <Animated.View style={[{ position: "absolute", inset: 0 }, eyes]}><Xeno part="eyes" /></Animated.View>
          </Animated.View>
        </Animated.View>
        {scenes.slice(1).map((scene, i) => <Print key={scene} scene={scene} index={i+1} motion={motion} />)}
      </View>
    </View>
  );
}
