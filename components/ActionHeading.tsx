import type { ReactNode } from "react";
import { Text, View } from "react-native";

import { QuickActionIcon } from "@/components/QuickActionIcon";
import type { QuickActionKey } from "@/lib/quickActions";

/** Carry the illustration from Quick actions through to its destination. */
export function ActionHeading({ action, title, subtitle, children }: {
  action: QuickActionKey;
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <View className="flex-row flex-wrap items-center gap-3">
      <View className="min-w-0 flex-auto flex-row items-center gap-3">
        <QuickActionIcon name={action} disabled={false} size={40} />
        <View className="min-w-0 flex-1 gap-1">
          <Text accessibilityRole="header" className="text-h3 font-bold text-text-primary">{title}</Text>
          {subtitle ? <Text className="text-body text-text-secondary">{subtitle}</Text> : null}
        </View>
      </View>
      {children}
    </View>
  );
}
