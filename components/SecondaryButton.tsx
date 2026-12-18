import { Pressable, Text, View, type PressableProps } from "react-native";

import { GROWS_WITH_LABEL } from "@/components/PrimaryButton";

type Props = {
  label: string;
  onPress?: PressableProps["onPress"];
  disabled?: boolean;
};

/**
 * Every action that is not the screen's primary one.
 *
 * Stays monochrome so the single yellow CTA keeps its meaning.
 */
export function SecondaryButton({ label, onPress, disabled }: Props) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      // At large text a label that wraps takes the lines it needs instead of losing its second
      // line to the fixed 44pt height ("Already have an" at 2.0). One line stays 44pt.
      style={GROWS_WITH_LABEL}
      className={disabled ? "gg-btn-secondary gg-disabled" : "gg-btn-secondary"}
    >
      {({ pressed }) => (
        <>
          {/* The label spans the button, centred, rather than sitting in a box as wide as Android
              measured it: a fraction short of the drawn width wrapped its last word out of a
              one-line box ("Sign" for "Sign Up", dev-client-layout-20261218). */}
          <Text className="grow shrink text-center text-button text-text-primary">{label}</Text>
          {pressed ? <View pointerEvents="none" className="gg-pressed absolute inset-0 rounded-field" /> : null}
        </>
      )}
    </Pressable>
  );
}
