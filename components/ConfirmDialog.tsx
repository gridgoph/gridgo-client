import { useCallback, useEffect, type ReactNode } from "react";
import { Modal, Platform, Pressable, ScrollView, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { DangerButton } from "@/components/DangerButton";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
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
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => { if (!busy) dismiss(); }}>
      <View className="flex-1 justify-center bg-scrim px-6">
        {dismissable ? (
          <Pressable
            accessible={Boolean(onDismiss)}
            focusable={Boolean(onDismiss)}
            accessibilityRole={onDismiss ? "button" : undefined}
            accessibilityLabel={onDismiss ? "Close" : undefined}
            onPress={dismiss}
            style={ABSOLUTE_FILL}
          />
        ) : null}

        <Animated.View
          accessibilityViewIsModal
          className="gap-4 rounded-card border border-outline bg-surface p-5"
          style={[{ maxHeight: "90%" }, cardStyle]}
        >
          {/* Long names and larger fonts must leave both answers in reach. */}
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerClassName="gap-4" bounces={false}>
            {leading ? <View aria-hidden>{leading}</View> : null}
            <Text className="text-h3 text-text-primary" accessibilityRole="header">
              {question}
            </Text>
            <Text className="text-body text-text-secondary">{body}</Text>
          </ScrollView>
          <View className="gap-3 pt-1">
            {/* Named explicitly: the same verb can appear on the screen behind the dialog, and the
                answer to the question has to be reachable without counting matches. */}
            {tone === "destructive" ? (
              <DangerButton
                label={confirmLabel}
                accessibilityLabel={confirmLabel}
                disabled={busy}
                onPress={onConfirm}
              />
            ) : (
              <PrimaryButton
                label={confirmLabel}
                accessibilityLabel={confirmLabel}
                disabled={busy}
                onPress={onConfirm}
              />
            )}
            <SecondaryButton ref={focusSafeAnswer} label={cancelLabel} disabled={busy} onPress={onCancel} />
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
