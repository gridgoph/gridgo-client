import type { ReactNode, Ref } from "react";
import { ActivityIndicator, Pressable, Text, View, type PressableProps } from "react-native";

import { useThemeColors } from "@/hooks/useTheme";

export type ButtonTone = "primary" | "secondary" | "danger";

export type ButtonProps = {
  /** A clear verb. "Approve & Continue", not "Submit". */
  label: string;
  onPress?: PressableProps["onPress"];
  disabled?: boolean | null;
  /** A glyph drawn before the label. Decorative: the label names the action. */
  icon?: ReactNode;
  /**
   * The press is being carried out: a spinner takes the icon's place and the button is announced
   * as busy. Pass `disabled` as well to refuse a second press, and say what is happening in the label.
   */
  busy?: boolean;
  /** The spoken name, when it must say more than the label. Keep the label's words in it. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  /** 48pt instead of 44, to sit level with a text field beside it. */
  tall?: boolean;
  /**
   * As wide as its label, for a button beside text or another button in a row. Without this, and
   * without a width of its own (`flex-1`), a phone gives it the whole row and squeezes the rest out
   * (rel731 A-48). Expo web does not show it.
   */
  hug?: boolean;
  /** Layout only: where the button sits in its row or column (`flex-1`, `mt-3`, `self-start`). */
  className?: string;
  ref?: Ref<View>;
};

const TONE = {
  primary: { box: "gg-btn-primary", label: "text-action-yellow-on", ink: "actionYellowOn" },
  secondary: { box: "gg-btn-secondary", label: "text-text-primary", ink: "textPrimary" },
  danger: { box: "gg-btn border border-error bg-surface", label: "text-error", ink: "error" },
} as const;

/** 44pt as before for one line at every text size (a 40pt line at 2.0 plus 2+2); taller only for a second line. */
export const GROWS_WITH_LABEL = { height: "auto", minHeight: 44, paddingVertical: 2 } as const;
const GROWS_FROM_FIELD_HEIGHT = { height: "auto", minHeight: 48, paddingVertical: 2 } as const;

/**
 * The one button box behind `PrimaryButton`, `SecondaryButton` and `DangerButton`.
 *
 * Screens used to draw their own `gg-btn-*` pressables whenever they needed an icon, a spoken
 * name or a place in a row. Each copy had a fixed 44pt height (a wrapped label lost its second
 * line at large text), its own pressed feedback and its own disabled styling. They are one
 * component now, so a button is the same height, dims the same way and answers a press the
 * same way wherever it is.
 *
 * A plain style object, never a style function: NativeWind drops a style function that sits
 * beside `className` on a phone (see `components/Pressable.tsx`).
 */
export function ButtonBase({
  tone,
  label,
  onPress,
  disabled,
  icon,
  busy,
  tall,
  hug,
  accessibilityLabel,
  accessibilityHint,
  testID,
  className,
  ref,
}: ButtonProps & { tone: ButtonTone }) {
  const colors = useThemeColors();
  const look = disabled
    ? { box: "gg-disabled-button", label: "text-text-muted", ink: "textMuted" as const }
    : TONE[tone];
  const lead = busy ? <ActivityIndicator size="small" color={colors[look.ink]} /> : icon;
  const box = [look.box, className].filter(Boolean).join(" ");
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      // Android can reuse a native button for a different action. Always
      // replace its previous description, even after the busy prop goes away.
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      // Keep an explicit false after the spinner stops, even when the label stays the same.
      accessibilityState={busy == null ? { disabled: Boolean(disabled) } : { disabled: Boolean(disabled), busy }}
      testID={testID}
      // At large text a label that wraps takes the lines it needs instead of losing its second
      // line to the fixed 44pt height ("Already have an" at 2.0). One line stays 44pt.
      style={tall ? GROWS_FROM_FIELD_HEIGHT : GROWS_WITH_LABEL}
      className={box}
    >
      {({ pressed }) => (
        <>
          {lead ? <View aria-hidden>{lead}</View> : null}
          {/* The label spans the button, centred, rather than sitting in a box as wide as Android
              measured it: a fraction short of the drawn width wrapped its last word out of a
              one-line box ("Sign" for "Sign Up", dev-client-layout-20261218). Beside an icon it
              keeps its own width, so the pair stays centred together. */}
          <Text className={`${lead || hug ? "" : "grow "}shrink text-center text-button ${look.label}`}>{label}</Text>
          {/* 8% pressed overlay, per the interaction spec. */}
          {pressed ? <View pointerEvents="none" className="gg-pressed absolute inset-0 rounded-field" /> : null}
        </>
      )}
    </Pressable>
  );
}
