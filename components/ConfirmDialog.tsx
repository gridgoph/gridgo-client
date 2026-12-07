import { useCallback, useEffect, type ReactNode } from "react";
import { Modal, Platform, Pressable, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { useReducedMotion } from "@/hooks/useReducedMotion";

type Props = {
  visible: boolean;
  /** The specific question — never "Are you sure?". */
  question: string;
  /** What happens, and what cannot be taken back. */
  body: string;
  /** The verb, matching the button that opened this. */
  confirmLabel: string;
  cancelLabel?: string;
  /** `destructive` for anything that removes work or cannot be undone. */
  tone?: "primary" | "destructive";
  busy?: boolean;
  /** A mark above the question — a warning's icon, say. Decorative. */
  leading?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
  /** The scrim or Android back, when that must not mean the cancel answer. Defaults to `onCancel`. */
  onDismiss?: () => void;
};

/**
 * Confirmation for an action that cannot be taken back.
 *
 * A centred dialog, not a sheet — it asks one question and takes an answer, and
 * both platforms put that in the middle of the screen rather than at the bottom.
 * The question names the thing and the consequence, so a client can answer it
 * without re-reading the screen behind it.
 *
 * The scrim dismisses a routine confirmation but **not** a destructive one: an
 * accidental tap beside the dialog must not be how work gets discarded. Android
 * back still cancels either, because the platform owns that gesture. For the
 * same reason a destructive dialog opens with keyboard focus on the safe answer
 * on web, as the dashboard's dialogs do: Enter must not be how work is lost.
 */
export function ConfirmDialog({
  visible,
  question,
  body,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "primary",
  busy,
  leading,
  onConfirm,
  onCancel,
  onDismiss,
}: Props) {
  const dismiss = onDismiss ?? onCancel;
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(0);

  // Restarted on each opening rather than reset on closing, so a closing
  // dialog keeps its size while the modal fades it out.
  useEffect(() => {
    if (!visible || reducedMotion) return;
    progress.value = 0;
    progress.value = withSpring(1, { damping: 26, stiffness: 380, mass: 0.8 });
  }, [visible, reducedMotion, progress]);

  /*
    The modal's own fade is the only fade. The card used to fade itself in as
    well, from fully transparent, on a second clock inside a window the modal
    had only just presented — so a late first frame could leave the
    question half drawn over a scrim that was already up, and closing snapped
    the card away before the scrim had gone. Now the card is always opaque, and
    the worst a missed frame can do is leave it a few percent small. Reduced
    motion drops the scale too; the dialog still fades in with the modal.
  */
  const cardStyle = useAnimatedStyle(() => ({
    transform: reducedMotion ? [] : [{ scale: 0.94 + progress.value * 0.06 }],
  }));

  const dismissable = tone !== "destructive" && !busy;

  // A ref callback runs once the button is in the modal, before
  // react-native-web's focus trap would put focus on the first button.
  const focusSafeAnswer = useCallback(
    (node: View | null) => {
      if (node && tone === "destructive" && Platform.OS === "web") node.focus();
    },
    [tone],
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={dismiss}>
      <View className="flex-1 justify-center bg-scrim px-6">
        {dismissable ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={onDismiss ? "Close" : cancelLabel}
            onPress={dismiss}
            style={ABSOLUTE_FILL}
          />
        ) : null}

        <Animated.View
          accessibilityViewIsModal
          className="gap-4 rounded-card border border-outline bg-surface p-5"
          style={cardStyle}
        >
          {leading ? <View aria-hidden>{leading}</View> : null}
          <Text className="text-h3 text-text-primary" accessibilityRole="header">
            {question}
          </Text>
          <Text className="text-body text-text-secondary">{body}</Text>
          <View className="gap-3 pt-1">
            {tone === "destructive" ? (
              <Pressable
                accessibilityRole="button"
                // Named explicitly: the same verb can appear on the screen
                // behind the dialog, and the answer to the question has to be
                // reachable without counting matches.
                accessibilityLabel={confirmLabel}
                accessibilityState={{ disabled: Boolean(busy) }}
                disabled={busy}
                onPress={onConfirm}
                className={
                  busy
                    ? "gg-btn-secondary gg-disabled border-error"
                    : "gg-btn-secondary border-error"
                }
              >
                <Text className="text-button text-error">{confirmLabel}</Text>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={confirmLabel}
                accessibilityState={{ disabled: Boolean(busy) }}
                disabled={busy}
                onPress={onConfirm}
                className={busy ? "gg-btn-primary gg-disabled" : "gg-btn-primary"}
              >
                <Text className="text-button text-action-yellow-on">{confirmLabel}</Text>
              </Pressable>
            )}
            <Pressable
              ref={focusSafeAnswer}
              accessibilityRole="button"
              disabled={busy}
              onPress={onCancel}
              className={busy ? "gg-btn-secondary gg-disabled" : "gg-btn-secondary"}
            >
              <Text className="text-button text-text-primary">{cancelLabel}</Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const ABSOLUTE_FILL = {
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
} as const;
