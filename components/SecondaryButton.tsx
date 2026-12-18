import { Pressable, Text, View, type PressableProps } from "react-native";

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
          <Text className="shrink text-center text-button text-text-primary">{label}</Text>
          {pressed ? <View pointerEvents="none" className="gg-pressed absolute inset-0 rounded-field" /> : null}
        </>
      )}
    </Pressable>
  );
}

/** 44pt as before for one line at every text size (a 40pt line at 2.0 plus 2+2); taller only for a second line. */
const GROWS_WITH_LABEL = { height: "auto", minHeight: 44, paddingVertical: 2 } as const;
