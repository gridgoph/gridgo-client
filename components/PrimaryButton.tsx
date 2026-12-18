import { Pressable, Text, View, type PressableProps } from "react-native";

type Props = {
  /** A clear verb. "Approve & Continue", not "Submit". */
  label: string;
  onPress?: PressableProps["onPress"];
  disabled?: boolean;
};

/**
 * The one primary action on a screen or bounded panel.
 *
 * Yellow is a finite attention budget. If a screen already has a
 * PrimaryButton, every other action on it is a SecondaryButton.
 */
export function PrimaryButton({ label, onPress, disabled }: Props) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      // At large text a label that wraps takes the lines it needs instead of losing its second
      // line to the fixed 44pt height ("Already have an" at 2.0). One line stays 44pt.
      style={GROWS_WITH_LABEL}
      className={disabled ? "gg-btn-primary gg-disabled" : "gg-btn-primary"}
    >
      {({ pressed }) => (
        <>
          {/* The label spans the button, centred, rather than sitting in a box as wide as Android
              measured it: a fraction short of the drawn width wrapped its last word out of a
              one-line box ("Sign" for "Sign Up", dev-client-layout-20261218). */}
          <Text className="grow shrink text-center text-button text-action-yellow-on">{label}</Text>
          {/* 8% pressed overlay, per the interaction spec. */}
          {pressed ? <View pointerEvents="none" className="gg-pressed absolute inset-0 rounded-field" /> : null}
        </>
      )}
    </Pressable>
  );
}

/** 44pt as before for one line at every text size (a 40pt line at 2.0 plus 2+2); taller only for a second line. */
export const GROWS_WITH_LABEL = { height: "auto", minHeight: 44, paddingVertical: 2 } as const;
