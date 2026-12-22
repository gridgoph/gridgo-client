import type { ReactNode, Ref } from "react";
import { Text, View } from "react-native";

type Props = {
  label: string;
  children: ReactNode;
  /** Native anchor when a long form scrolls to the first incomplete field. */
  fieldRef?: Ref<View>;
  /** Explains the field before the client can get it wrong. */
  helper?: string | null;
  /** What is wrong and how to fix it. Replaces the helper when present. */
  error?: string | null;
  /** Marked so a client knows what they may skip. */
  optional?: boolean;
};

/**
 * One labelled control, with a single line underneath that either explains the
 * field or says what to fix.
 *
 * A label labels and helper text explains — neither does the other's job — and
 * every field on a screen keeps the same vertical rhythm.
 */
export function FormField({ label, children, helper, error, optional, fieldRef }: Props) {
  return (
    <View className="gap-2" ref={fieldRef} collapsable={fieldRef ? false : undefined}>
      <View className="flex-row flex-wrap items-baseline gap-x-2 gap-y-1">
        <Text className="max-w-full text-body font-medium text-text-primary">{label}</Text>
        {optional ? <Text className="text-caption text-text-muted">Optional</Text> : null}
      </View>
      {children}
      {error ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" className="text-caption text-error">{error}</Text>
      ) : helper ? (
        <Text className="text-caption text-text-secondary">{helper}</Text>
      ) : null}
    </View>
  );
}

/**
 * Eyebrow above a group of fields. Only used where the grouping is real —
 * what the job is, when it is due, where it goes.
 */
export function FormSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <View className="gap-4">
      <Text className="text-overline text-text-muted">{title.toUpperCase()}</Text>
      {children}
    </View>
  );
}
