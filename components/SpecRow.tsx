import { Text, View } from "react-native";

type Props = {
  label: string;
  value: string;
  /**
   * A value that must stay in one piece, such as an amount: at large text it
   * drops below the label rather than break ("₱43.50" was four lines at 2.0).
   */
  whole?: boolean;
};

/**
 * One line of a specification: what it is on the left, what it is set to on
 * the right, closed by a hairline. Used wherever the app states the agreed
 * facts of a job — size, material, quantity, deadline.
 */
export function SpecRow({ label, value, whole = false }: Props) {
  if (whole) {
    return (
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-4 border-b border-outline-subtle py-3">
        <Text className="shrink text-body text-text-secondary">{label}</Text>
        <Text className="ml-auto text-right text-body text-text-primary">{value}</Text>
      </View>
    );
  }
  return (
    <View className="flex-row items-baseline justify-between gap-4 border-b border-outline-subtle py-3">
      {/* The label keeps its line; a long value (an address) wraps instead. */}
      <Text className="shrink-0 text-body text-text-secondary">{label}</Text>
      <Text className="shrink text-right text-body text-text-primary">{value}</Text>
    </View>
  );
}
