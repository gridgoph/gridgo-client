import { type ReactNode, useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { PrimaryButton } from "@/components/PrimaryButton";
import { useThemeColors } from "@/hooks/useTheme";
import { serverNow } from "@/lib/serverClock";
import { normalizeOtp, OTP_LENGTH, otpReady } from "@/lib/otp";

type Props = {
  heading: string;
  body: string;
  code: string;
  onChangeCode: (code: string) => void;
  onSubmit: () => void;
  /** Omit when Clerk did not mail a code (TOTP / backup). */
  onResend?: () => void;
  /** Optional API deadline. Other identity providers control their own resend policy. */
  resendAfter?: string | null;
  busy: boolean;
  submitLabel: string;
  busyLabel?: string;
  error?: ReactNode;
};

/**
 * `FormScreen`'s `bottomOffset` while a code is typed: from the caret down past
 * Resend and the submit button, which the number pad hid on a small iPhone.
 * iOS also lays a 48-point bar with its own Go key above the pad.
 */
export const OTP_KEYBOARD_CLEARANCE = Platform.OS === "ios" ? 260 : 156;

/**
 * The emailed / MFA one-time code. Not the password-recovery field.
 *
 * One native input owns autofill (`oneTimeCode`); the six boxes are the
 * product surface. A second hidden field would steal the SMS code.
 */
export function OtpCodeStep({
  heading,
  body,
  code,
  onChangeCode,
  onSubmit,
  onResend,
  resendAfter,
  busy,
  submitLabel,
  busyLabel = "Checking…",
  error,
}: Props) {
  const colors = useThemeColors();
  const digits = normalizeOtp(code);
  const ready = otpReady(digits);
  /** The error is about the last code sent, so it goes once the client types another, and the button comes back above the number pad. */
  const [edited, setEdited] = useState(false);
  const submit = () => {
    setEdited(false);
    onSubmit();
  };
  const caret = Math.min(digits.length, OTP_LENGTH - 1);

  return (
    <View className="gap-7">
      <View className="gap-2">
        <Text className="text-display font-black text-text-primary" accessibilityRole="header">
          {heading}
        </Text>
        <Text className="text-body-lg text-text-secondary">{body}</Text>
      </View>

      <View className="gap-3">
        <Text className="text-caption text-text-muted">Verification code</Text>
        <View className="relative">
          <View className="flex-row gap-2" pointerEvents="none" aria-hidden>
            {Array.from({ length: OTP_LENGTH }, (_, index) => {
              const filled = Boolean(digits[index]);
              const current = !busy && index === caret && digits.length < OTP_LENGTH;
              return (
                <View
                  key={index}
                  className={
                    current
                      ? "h-14 flex-1 items-center justify-center rounded-field border-2 border-accent bg-surface"
                      : filled
                        ? "h-14 flex-1 items-center justify-center rounded-field border border-outline bg-surface-high"
                        : "h-14 flex-1 items-center justify-center rounded-field border border-outline bg-surface"
                  }
                >
                  <Text numberOfLines={1} adjustsFontSizeToFit className="text-h2 font-bold text-text-primary">
                    {digits[index] ?? ""}
                  </Text>
                </View>
              );
            })}
          </View>
          <TextInput
            value={digits}
            onChangeText={(value) => {
              setEdited(true);
              onChangeCode(normalizeOtp(value));
            }}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={OTP_LENGTH}
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            caretHidden
            editable={!busy}
            returnKeyType="go"
            onSubmitEditing={() => {
              if (ready && !busy) submit();
            }}
            accessibilityLabel="Verification code"
            style={[
              StyleSheet.absoluteFill,
              {
                color: colors.textPrimary,
                opacity: 0.02,
                fontSize: 16,
              },
            ]}
          />
        </View>
        {onResend ? (
          <ResendControl key={resendAfter} deadline={resendAfter} onPress={() => { setEdited(false); onResend(); }} busy={busy} />
        ) : null}
      </View>

      {edited ? null : error}

      <PrimaryButton
        label={busy ? busyLabel : submitLabel}
        disabled={!ready || busy}
        onPress={submit}
      />
    </View>
  );
}

function secondsLeft(deadline?: string | null) {
  const due = deadline ? Date.parse(deadline) : NaN;
  return Number.isFinite(due) ? Math.max(0, Math.ceil((due - serverNow().getTime()) / 1000)) : 0;
}

function ResendControl({ deadline, onPress, busy }: {
  deadline?: string | null;
  onPress: () => void;
  busy: boolean;
}) {
  const [remaining, setRemaining] = useState(() => secondsLeft(deadline));
  const waiting = remaining > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setRemaining(secondsLeft(deadline)), 1000);
    return () => clearInterval(timer);
  }, [deadline, waiting]);
  const disabled = busy || waiting;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={waiting
        ? `Resend code in ${remaining} ${remaining === 1 ? "second" : "seconds"}`
        : "Resend code"}
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={onPress}
      className="gg-touch -mt-1 self-start justify-center"
    >
      <Text className={disabled ? "text-button text-text-secondary" : "text-button text-text-primary"}>
        {waiting ? `Resend in ${remaining}s` : "Resend code"}
      </Text>
    </Pressable>
  );
}
