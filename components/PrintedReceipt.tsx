import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ScrollView, Text, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { ReceiptSlip } from "@/components/ReceiptSlip";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors, useThemeName } from "@/hooks/useTheme";
import type { ReceiptView } from "@/lib/receipt";
import {
  PRINT_END_FRAME,
  PRINT_FEED_CURVE,
  PRINT_FEED_MS,
  PRINT_OVERSHOOT_PX,
  PRINT_SETTLE_MS,
  printStartFrame,
  slipIsCompact,
  slipFeedFrom,
  THANKS_DELAY_MS,
  THANKS_FADE_MS,
  THANKS_RISE_PX,
  thanksFitsFooter,
} from "@/lib/receiptPrint";

type Props = {
  referenceCopy?: boolean;
  /** The summary to print; null while it is still being read. */
  view: ReceiptView | null;
  showServiceFee: boolean;
  /** The thank-you, which fades in as the slip comes to rest. */
  thanks: ReactNode;
  /** What happens next, read under the slip rather than pinned over it. */
  note?: ReactNode;
  /** The screen's actions. On screen from the first frame and never animated. */
  actions: ReactNode;
  /**
   * Whether the screen is on display yet. The print waits for it, so it never
   * plays out under the push transition. Defaults to now.
   */
  shown?: boolean;
  /**
   * Called once, as the slip starts to print — or, with reduce motion, as it
   * first shows at rest. The receipt's ping rides on it.
   */
  onPrint?: () => void;
};

/** A paper feed: an even pace out of the slot, easing only at the ends. */
const FEED_EASING = Easing.bezier(...PRINT_FEED_CURVE);

/**
 * The order-placed moment: the order summary printing out of a slot.
 *
 * A slot sits at the top of the screen and the slip feeds down out of it,
 * torn edge first, so the total and the payment line arrive before the
 * header — the way a hanging till slip reads. It overshoots its rest by a few
 * pixels and settles: the tear. The thank-you fades in underneath as it stops.
 * One orchestrated moment, timed in `lib/receiptPrint.ts`.
 *
 * The thank-you sits in the pinned footer, over the actions, rather than under
 * the slip: a slip with a few lines is taller than a phone, and a thank-you
 * below the fold is a moment that never visibly ends. It is one line, so the
 * footer leaves the slip most of the screen (B2911823); should the footer
 * still outgrow `RECEIPT_FOOTER_MAX_SHARE` — large text, a short phone — the
 * thank-you moves under the slip and only the actions stay pinned.
 *
 * It starts once the slip has been measured and the screen has finished
 * sliding in (`shown`): started on mount, the feed ran under the push and a
 * slow phone showed it already at rest (#229). `onPrint` fires at that same
 * beat, under reduce motion too, so the sound is never the only thing missing.
 *
 * None of it carries state or holds the client up. The slip's words are all
 * there from the first frame for a screen reader; any touch on the slip
 * finishes the print at once; reduce motion shows the slip already in place.
 * The actions are on screen from the first frame and are never animated.
 */
export function PrintedReceipt({
  referenceCopy = false,
  view,
  showServiceFee,
  thanks,
  note,
  actions,
  shown = true,
  onPrint,
}: Props) {
  const reducedMotion = useReducedMotion();
  const colors = useThemeColors();
  const theme = useThemeName();
  const { height: screenHeight } = useWindowDimensions();
  // Once the thank-you has left the footer it stays out, so the footer it
  // leaves behind cannot measure small enough to pull it back and flicker.
  const [thanksInline, setThanksInline] = useState(false);
  const onFooterLayout = (event: LayoutChangeEvent) => {
    if (!thanksInline && !thanksFitsFooter(screenHeight, event.nativeEvent.layout.height)) {
      setThanksInline(true);
    }
  };

  const start = printStartFrame(reducedMotion);
  const slipOffset = useSharedValue(start.slipOffset);
  const thanksOpacity = useSharedValue(start.thanksOpacity);
  // Set once the print has run, been skipped, or was never going to move.
  const settled = useRef(reducedMotion);

  const finish = () => {
    settled.current = true;
    cancelAnimation(slipOffset);
    cancelAnimation(thanksOpacity);
    slipOffset.set(PRINT_END_FRAME.slipOffset);
    thanksOpacity.set(PRINT_END_FRAME.thanksOpacity);
  };

  // The slip's height, once laid out; the feed starts from it.
  const slipHeight = useRef<number | null>(null);
  // Set once the print's beat has come, whether or not the paper moved.
  const printed = useRef(false);

  const print = useCallback(() => {
    if (printed.current || slipHeight.current == null || !shown) return;
    printed.current = true;
    onPrint?.();
    // Reduce motion, or a touch that already landed it: the slip is at rest.
    if (settled.current) return;
    settled.current = true;
    const timing = { easing: FEED_EASING, reduceMotion: ReduceMotion.System };
    slipOffset.set(slipFeedFrom(slipHeight.current));
    slipOffset.set(
      withSequence(
        withTiming(PRINT_OVERSHOOT_PX, { ...timing, duration: PRINT_FEED_MS }),
        withTiming(0, { ...timing, duration: PRINT_SETTLE_MS }),
      ),
    );
    thanksOpacity.set(
      withDelay(
        THANKS_DELAY_MS,
        withTiming(1, { ...timing, duration: THANKS_FADE_MS }),
        ReduceMotion.System,
      ),
    );
  }, [shown, onPrint, slipOffset, thanksOpacity]);

  const onSlipLayout = (event: LayoutChangeEvent) => {
    if (slipHeight.current == null) slipHeight.current = event.nativeEvent.layout.height;
    print();
  };

  // The screen finishing its push is the other half of the cue.
  useEffect(() => {
    print();
  }, [print]);

  // The platform answers "reduce motion?" asynchronously, so a phone that asks
  // for it can start with the print already running. Land it the moment it does.
  useEffect(() => {
    if (!reducedMotion) return;
    settled.current = true;
    cancelAnimation(slipOffset);
    cancelAnimation(thanksOpacity);
    slipOffset.set(PRINT_END_FRAME.slipOffset);
    thanksOpacity.set(PRINT_END_FRAME.thanksOpacity);
  }, [reducedMotion, slipOffset, thanksOpacity]);

  const slipStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: slipOffset.value }],
  }));
  const thanksStyle = useAnimatedStyle(() => ({
    opacity: thanksOpacity.value,
    transform: [{ translateY: (1 - thanksOpacity.value) * THANKS_RISE_PX }],
  }));

  const thanksView = (
    <Animated.View testID="receipt-thanks" style={thanksStyle}>
      {view ? thanks : null}
    </Animated.View>
  );

  // The mouth of the slot is the darkest thing near it in either theme.
  const mouth = theme === "dark" ? colors.canvas : colors.accent;

  return (
    <>
      <ScrollView
        testID="receipt-print"
        overScrollMode="never"
        className="gg-screen"
        contentContainerClassName={slipIsCompact(screenHeight) ? "gg-page pb-10 pt-2" : "gg-page pb-10 pt-4"}
        onTouchStart={finish}
      >
        <View
          className="h-5 justify-center rounded-pill border border-outline bg-surface-variant px-3"
          aria-hidden
        >
          <View className="h-1 rounded-pill" style={{ backgroundColor: mouth }} />
        </View>

        {view ? (
          <View className="-mt-2.5 mx-4 overflow-hidden">
            <Animated.View testID="receipt-slip-feed" style={slipStyle} onLayout={onSlipLayout}>
              <ReceiptSlip
                view={view}
                referenceCopy={referenceCopy}
                showServiceFee={showServiceFee}
                compact={slipIsCompact(screenHeight)}
              />
            </Animated.View>
            {/* The slot's shadow on the paper, so the slip reads as coming out of it. */}
            <View pointerEvents="none" className="absolute inset-x-0 top-0 h-3" aria-hidden>
              <Svg width="100%" height="100%">
                <Defs>
                  <LinearGradient id="slot-shadow" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={mouth} stopOpacity={0.42} />
                    <Stop offset="1" stopColor={mouth} stopOpacity={0} />
                  </LinearGradient>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#slot-shadow)" />
              </Svg>
            </View>
          </View>
        ) : (
          <Text className="pt-4 text-center text-caption text-text-muted">
            {referenceCopy ? "Loading your receipt…" : "Printing your order summary…"}
          </Text>
        )}

        {view && thanks && thanksInline ? (
          <View className="mx-4 pt-6">{thanksView}</View>
        ) : null}
        {view && note ? <View className="mx-4 pt-4">{note}</View> : null}
      </ScrollView>

      <View
        testID="receipt-footer"
        className="gap-3 border-t border-outline bg-surface px-4 pb-2 pt-3"
        onLayout={onFooterLayout}
      >
        {thanks && !thanksInline ? thanksView : null}
        <View className="flex-row flex-wrap gap-2">{actions}</View>
      </View>
    </>
  );
}
