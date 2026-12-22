import { usePreventRemove } from "expo-router/react-navigation";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import Animated, { SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorState } from "@/components/ErrorState";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { TextField } from "@/components/form/TextField";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";

/**
 * "What needs to change?" — the reason that goes back with the artwork proof.
 *
 * A route rather than an overlay, so the back gesture and Android's back button
 * close it like any screen. A half-written reason is work worth asking about
 * before it is thrown away.
 *
 * There is one proof decision left in the product: Operations' artwork proof.
 * The supplier print proof loop was removed from the platform, so this sheet
 * has one destination and the state is decided here, never carried in the URL.
 */
export default function RequestChangesSheet() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const router = useRouter();
  const colors = useThemeColors();
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();

  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const trimmed = reason.trim();
  const tooShort = trimmed.length < MIN_REASON;

  // The scrim, Cancel, the back gesture and Android's back button all route
  // through here, so a typed reason is never lost to any of them silently.
  const hasWork = trimmed.length > 0 && !busy;
  usePreventRemove(hasWork, () => setConfirmDiscard(true));

  const send = useCallback(async () => {
    if (!orderId || tooShort || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.transitionOrder(orderId, "client_correction", {
        reason: trimmed,
        note: trimmed,
      });
      setReason("");
      router.back();
    } catch (e) {
      setError(
        userFacingError(
          e,
          "Check your connection and try again. Your changes haven’t been sent.",
        ),
      );
      setBusy(false);
    }
  }, [orderId, tooShort, trimmed, router, busy]);

  return (
    /*
      The surface is drawn here on both platforms, over a transparent modal (see
      the root layout), and `padding` grows the space under it by the keyboard's
      height, as `components/Sheet.tsx` does. Android had the platform's own form
      sheet sized to its content; with the keyboard opening at the same moment it
      showed the keyboard and no form (rel731 A-41).
    */
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: "flex-end" }}>
      {/* The scrim closes the sheet like Cancel does, so a typed reason still
          goes through the discard question. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        disabled={busy}
        onPress={() => router.back()}
        style={{ ...ABSOLUTE_FILL, backgroundColor: colors.scrim }}
      />
      <Animated.View
        entering={reducedMotion ? undefined : SlideInDown.duration(220)}
        accessibilityViewIsModal
        testID="request-changes-surface"
        className="gap-5 rounded-t-card border-t border-outline bg-surface px-4 pt-5"
        style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
      >
        <View className="gap-2">
          <Text className="text-h2 text-text-primary">What needs to change?</Text>
          <Text className="text-body text-text-secondary">
            Tell Operations what to fix and where. Next, you’ll send your artwork again so they can check it.
          </Text>
        </View>

        <View className="gap-2">
          <TextField
            value={reason}
            onChangeText={setReason}
            placeholder="For example, the logo is cut off on the right."
            multiline
            multilineMinHeight={112}
            maxLength={500}
            autoFocus
            editable={!busy}
            accessibilityLabel="What needs to change"
          />
          {tooShort ? (
            <Text className="text-caption text-text-muted">
              At least {MIN_REASON} characters.
            </Text>
          ) : (
            <Text className="text-caption text-text-muted">
              {500 - trimmed.length} characters left.
            </Text>
          )}
        </View>

        {error ? <ErrorState label="Not sent" body={error} /> : null}

        <View className="gap-3">
          <PrimaryButton
            label={busy ? "Sending…" : "Request changes"}
            disabled={tooShort || busy}
            onPress={() => void send()}
          />
          <SecondaryButton
            label="Cancel"
            disabled={busy}
            onPress={() => router.back()}
          />
        </View>
      </Animated.View>

      <ConfirmDialog
        visible={confirmDiscard}
        question="Discard what you have written?"
        body="Your note hasn’t been sent. Discarding it leaves the order unchanged."
        confirmLabel="Discard it"
        cancelLabel="Keep writing"
        tone="destructive"
        onConfirm={() => {
          setConfirmDiscard(false);
          setReason("");
          // The prevent-remove guard is keyed off the text, so clearing it and
          // dismissing on the next tick lets the platform finish its own
          // gesture instead of fighting it.
          requestAnimationFrame(() => router.back());
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </KeyboardAvoidingView>
  );
}

const ABSOLUTE_FILL = {
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
} as const;

/** Shortest reason that tells someone what to fix. */
const MIN_REASON = 10;
