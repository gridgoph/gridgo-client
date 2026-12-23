import { Text, View } from "react-native";

import type { ApprovalReviewItem } from "@/lib/approvalProof";

/**
 * Exactly what an approval covers, item by item: what it is, how many, the
 * options, the artwork and links, the client's note, and every upload warning,
 * accepted or not. The same list draws the basket being approved at checkout and
 * the frozen record afterwards, so the two read alike.
 */
export function ApprovalReviewList({ items }: { items: ApprovalReviewItem[] }) {
  if (!items.length) {
    return <Text className="text-body text-text-secondary">GRIDGO kept no item details on this record.</Text>;
  }
  return (
    <View className="gap-3">
      {items.map((item, index) => (
        <View
          key={item.key}
          className={index > 0 ? "gap-1 border-t border-outline-subtle pt-3" : "gap-1"}
        >
          <View className="flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <Text className="min-w-[112px] flex-1 text-body font-bold text-text-primary">{item.name}</Text>
            <Text className="max-w-full text-caption text-text-secondary">{item.quantity}</Text>
          </View>
          {item.specs.length ? (
            <Text className="text-caption text-text-secondary">{item.specs.join(" · ")}</Text>
          ) : null}
          {item.pages ? <Text className="text-caption font-medium text-text-primary">{item.pages}</Text> : null}
          {item.artwork.length ? (
            item.artwork.map((line, at) => (
              // A long name keeps both ends on screen, and is read out whole.
              <Text
                key={`${line}-${at}`}
                className="text-caption text-text-secondary"
                numberOfLines={1}
                ellipsizeMode="middle"
                accessibilityLabel={line}
              >
                {line}
              </Text>
            ))
          ) : (
            <Text className="text-caption text-text-muted">No artwork attached</Text>
          )}
          {item.instructions ? (
            <Text className="text-caption text-text-secondary">Note: {item.instructions}</Text>
          ) : null}
          {[...(item.openWarnings ?? []), ...item.acceptedWarnings].map((line, at) => (
            <Text key={`${line}-${at}`} className="text-caption text-warning">
              {line}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}
