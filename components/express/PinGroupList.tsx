import { Pressable, ScrollView, Text, View } from "react-native";

import type { GroupListRow } from "@/lib/printerMap";

/**
 * The shops of one building when there are too many to fan out round the pin
 * on a phone: one row each, as its pin says it. A row opens that shop's card,
 * exactly as tapping its pin does. It sits just above the bottom panel.
 */
export function PinGroupList({
  rows,
  bottom,
  maxHeight,
  onPick,
  onClose,
}: {
  rows: GroupListRow[];
  /** How much of the map's foot the bottom panel covers. */
  bottom: number;
  /** The room between the bottom panel and the map's own controls. */
  maxHeight: number;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <View
      testID="pin-group-list"
      className="absolute left-4 right-4 rounded-card border border-outline bg-surface shadow-sheet"
      style={{ bottom: bottom + 8, maxHeight }}
    >
      <View className="flex-row items-center justify-between pl-4">
        <Text className="text-body font-bold text-text-primary" accessibilityRole="header">
          {`${rows.length} shops here`}
        </Text>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close the list of shops here"
          className="h-11 min-w-11 items-center justify-center px-4"
        >
          <Text className="text-body font-bold text-text-primary underline">Close</Text>
        </Pressable>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled">
        {rows.map((row) => (
          <Pressable
            key={row.id}
            onPress={() => onPick(row.id)}
            accessibilityRole="button"
            accessibilityLabel={`${row.name}, ${row.line}`}
            className="min-h-14 justify-center border-t border-outline-subtle px-4 py-2"
          >
            <Text className="text-body font-medium text-text-primary" numberOfLines={1}>
              {row.name}
            </Text>
            <Text className="text-caption text-text-secondary">{row.line}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
