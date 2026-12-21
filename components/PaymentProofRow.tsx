import { Check, RotateCw, Trash2 } from "lucide-react-native";
import { ActivityIndicator, Image, Text, View } from "react-native";
import { PrintSticker } from "@/components/PrintSticker";
import { Pressable } from "@/components/Pressable";
import { WhyWeAsk } from "@/components/legal/WhyWeAsk";
import { UploadBar, useSlowCheck } from "@/components/upload/UploadBar";
import { useThemeColors } from "@/hooks/useTheme";
import type { usePaymentProof } from "@/hooks/usePaymentProof";
import { uploadStage, uploadStageLine } from "@/lib/upload/policy";

/**
 * The receipt screenshot.
 *
 * Checkout will not take the order without it, so it is asked for here rather
 * than after the button refuses. Progress is honest: the bar filling means the
 * bytes left the phone, then "Checking" while GRIDGO stores it, and only a
 * file id back from GRIDGO is a tick. A failed screenshot is kept: Try again
 * sends the same picture without the picker.
 */
export function PaymentProofRow({
  simulated = false,
  compact = false,
  state,
  disabled = false,
  reading,
  error,
  onPick,
  onView,
  onReset,
  onRetry,
}: {
  simulated?: boolean;
  compact?: boolean;
  state: ReturnType<typeof usePaymentProof>["state"];
  reading: boolean;
  disabled?: boolean;
  error: string | null;
  onPick: () => void;
  onView: () => void;
  onReset: () => void;
  /** Send the same screenshot again after it failed. */
  onRetry?: () => void;
}) {
  const colors = useThemeColors();
  const sending = state.phase === "sending";
  const stored = state.phase === "stored";
  const stage = uploadStage(state.progress);
  const slow = useSlowCheck(sending && stage === "checking");
  const retryable = state.phase === "failed" && Boolean(onRetry) && Boolean(state.localUri);

  return (
    <View className="gap-3 pt-2">
      <View className="flex-row flex-wrap items-center gap-2">
        <PrintSticker name="photo" size={26} />
        <Text className="min-w-0 shrink text-body-lg font-bold text-text-primary">
          {simulated ? "Sample receipt" : "Payment screenshot"}
        </Text>
        {reading ? (
          <View className="flex-row items-center gap-2">
            <ActivityIndicator size="small" color={colors.textMuted} />
            <Text className="text-caption text-text-muted">Reading…</Text>
          </View>
        ) : stored ? (
          <View className="gg-chip">
            <Check size={13} color={colors.success} strokeWidth={2.5} />
            <Text className="text-caption text-text-secondary">Uploaded</Text>
          </View>
        ) : null}
      </View>

      {stored && state.localUri ? (
        <Pressable
          onPress={onView}
          accessibilityRole="button"
          accessibilityLabel="Open the payment screenshot"
        >
          <Image
            source={{ uri: state.localUri }}
            accessibilityLabel="Payment screenshot preview"
            resizeMode="contain"
            style={{ height: 160, width: "100%", borderRadius: 8 }}
          />
        </Pressable>
      ) : null}

      {(!compact || error || state.phase !== "empty" || simulated) && (
        <Text
          accessibilityRole={error || state.phase === "failed" ? "alert" : undefined}
          className={error || state.phase === "failed" ? "text-caption text-error" : "text-caption text-text-secondary"}
        >
          {error || (state.phase === "empty"
            ? (simulated ? "Upload a sample receipt for this review order." : "The screenshot of your QR transfer, so Operations can match it.")
            : state.phase === "sending"
              ? uploadStageLine(stage, state.progress, { slow, noun: "screenshot" })
              : stored
                ? "Tap the picture to view it."
                : (state.error ?? "That screenshot did not reach GRIDGO."))}
        </Text>
      )}

      {sending ? <UploadBar stage={stage} progress={state.progress} /> : null}

      {!simulated && <WhyWeAsk>Used only to match your payment to this order.</WhyWeAsk>}

      <View className="flex-row flex-wrap items-center gap-2">
        {retryable ? (
          <Pressable
            onPress={onRetry}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel="Send the same screenshot again"
            accessibilityState={{ disabled }}
            className={disabled ? "gg-btn-secondary gg-disabled min-w-32 flex-1" : "gg-btn-secondary min-w-32 flex-1"}
            style={({ pressed }) => (pressed && !disabled ? { opacity: 0.85 } : undefined)}
          >
            <RotateCw size={16} color={colors.textPrimary} strokeWidth={2} aria-hidden />
            <Text className="text-button text-text-primary">Try again</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={onPick}
          disabled={sending || disabled}
          accessibilityRole="button"
          // The name holds the words on the button (Label in Name): a role
          // or voice-control "Add screenshot" found nothing when it read
          // "Add the screenshot" (gg-e2e-dev-run-e, checkout).
          accessibilityLabel={stored || retryable ? "Choose another screenshot" : "Add screenshot"}
          accessibilityState={{ disabled: sending || disabled }}
          className={sending || disabled ? "gg-btn-secondary gg-disabled min-w-32 flex-1" : "gg-btn-secondary min-w-32 flex-1"}
          style={({ pressed }) => (pressed && !sending && !disabled ? { opacity: 0.85 } : undefined)}
        >
          <Text className="text-button text-text-primary">
            {state.phase === "stored" || retryable ? "Choose another" : "Add screenshot"}
          </Text>
        </Pressable>
        {stored && state.localUri ? (
          <Pressable
            onPress={onView}
            accessibilityRole="button"
            accessibilityLabel="View the payment screenshot"
            className="gg-btn-secondary px-4"
            style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
          >
            <Text className="text-button text-text-primary">View</Text>
          </Pressable>
        ) : null}
        {stored ? (
          <Pressable
            onPress={onReset}
            disabled={disabled}
            accessibilityState={{ disabled }}
            accessibilityRole="button"
            accessibilityLabel="Remove the screenshot"
            className="gg-btn-secondary px-4"
            style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
          >
            <Trash2 size={16} color={colors.textMuted} strokeWidth={2} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

