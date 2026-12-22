import { useWindowDimensions, type ScrollViewProps, type StyleProp, type ViewStyle } from "react-native";
import { KeyboardAwareScrollView, KeyboardStickyView } from "react-native-keyboard-controller";
import { useState, type ReactNode, type Ref } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Screen, type Edge } from "@/components/Screen";
import { useThemeColors } from "@/hooks/useTheme";
import { KEYBOARD_DISMISS_MODE } from "@/lib/keyboardDismiss";

/**
 * The gap kept between the caret and the top of the keyboard.
 *
 * Enough that the line being typed is not pressed against the keyboard, and
 * enough that a field's helper or error line under it is still readable — the
 * sign-up form says why a field is wrong directly beneath it, and a rule you
 * cannot see while correcting it is not a rule you can follow.
 */
export const KEYBOARD_CARET_GAP = 28;

type Props = {
  /**
   * Which physical edges this screen owns. A screen under a visible header
   * never claims `"top"` — the header has already cleared the status bar.
   */
  edges?: readonly Edge[];
  contentContainerStyle?: StyleProp<ViewStyle>;
  overScrollMode?: ScrollViewProps["overScrollMode"];
  onScroll?: ScrollViewProps["onScroll"];
  children: ReactNode;
  /**
   * Anything that belongs beside the scroll rather than inside it — the
   * dialogs and waits drawn over the screen (`ConfirmDialog`,
   * `LoadingOverlay`, `ConfirmDialog`), and the `Stack.Screen` a
   * deep-linked route declares to give itself a way back.
   */
  overlay?: ReactNode;
  /** A commit bar that stays below the scroll, inside the safe area. */
  footer?: ReactNode;
  /**
   * Room kept between the caret and the keyboard, when a form needs more than
   * the usual gap to keep its submit button in view too (`submitClearance`).
   */
  bottomOffset?: number;
  /** Lets a long form jump to the first missing field. */
  scrollRef?: Ref<{ scrollTo?: (opts: { y: number; animated?: boolean }) => void }>;
};

/**
 * The shell every screen with a text input opens through.
 *
 * The rule it exists to keep: **the field you are typing into stays visible,
 * and the button that submits the form is reachable without dismissing the
 * keyboard.** That is more than padding a container. React Native's
 * `KeyboardAvoidingView` shrinks or pads whatever it wraps and stops there — it
 * never scrolls, so on a form longer than a phone (sign-up's five fields, the
 * request stepper's specification and address) the correct amount of space
 * appeared at the bottom while the caret stayed under the keyboard. It also
 * takes a different `behavior` per platform, and under Android's edge-to-edge
 * — mandatory from Expo SDK 54 — `adjustResize` no longer shrinks the window,
 * so the `undefined` behavior this app passed there did nothing at all.
 *
 * `KeyboardAwareScrollView` reads the focused input's own frame and scrolls it
 * above the keyboard, then extends the scrollable area by the keyboard's height
 * so everything below the field — including the submit button — can still be
 * reached. One component, no per-platform behavior, no header offset to keep in
 * sync with the navigator.
 *
 * `keyboardShouldPersistTaps="handled"` is what makes tapping the background
 * dismiss the keyboard while a tap on a button still presses it, rather than
 * being swallowed as a dismissal. On Android a drag dismisses too; on iOS the
 * keyboard follows the finger, which is the platform's own gesture.
 *
 * On web every binding in the library is a no-op, so this is a plain
 * `ScrollView` there — which is honest, because a browser has no soft keyboard
 * to avoid.
 */
export function FormScreen({
  edges = BOTTOM_ONLY,
  contentContainerStyle,
  overScrollMode,
  children,
  overlay,
  footer,
  scrollRef,
  onScroll,
  bottomOffset = KEYBOARD_CARET_GAP,
}: Props) {
  const colors = useThemeColors();
  const { bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [barHeight, setBarHeight] = useState(0);
  // The scroll view already reserves space for this sibling. Raise compact
  // actions with the keyboard and allow for their measured height when
  // revealing a field. A tall summary must leave room to type.
  const lift = !!footer && barHeight > 0 && barHeight <= height / 4;

  return (
    <Screen edges={edges}>
      <KeyboardAwareScrollView
        testID="form-scroll"
        ref={scrollRef as never}
        overScrollMode={overScrollMode}
        onScroll={onScroll}
        scrollEventThrottle={onScroll ? 64 : undefined}
        style={{ flex: 1, backgroundColor: colors.canvas }}
        contentContainerStyle={contentContainerStyle}
        bottomOffset={bottomOffset + (lift ? barHeight : 0)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={KEYBOARD_DISMISS_MODE}
      >
        {children}
      </KeyboardAwareScrollView>
      {footer ? (
        <KeyboardStickyView
          testID="form-actions"
          enabled={lift}
          offset={{ opened: edges.includes("bottom") ? bottom : 0 }}
          onLayout={({ nativeEvent }) => setBarHeight(Math.ceil(nativeEvent.layout.height))}
        >
          {footer}
        </KeyboardStickyView>
      ) : null}
      {overlay}
    </Screen>
  );
}

const BOTTOM_ONLY: readonly Edge[] = ["bottom"];
