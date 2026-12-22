import type { ReactNode } from "react";
import { View } from "react-native";

import { Screen } from "@/components/Screen";
import { useQuickActions } from "@/store/quickActions";

/**
 * A main tab: canvas and status-bar inset.
 *
 * Home, Orders, Notifications and Account all open through this. The yellow
 * "+" lives in the centre of the tab bar now (client#335), not on each
 * screen, so it can never drift onto one tab and off another.
 */
export function TabScreen({ children }: { children: ReactNode }) {
  const covered = useQuickActions((state) => state.open);
  return (
    <View
      className="flex-1"
      pointerEvents={covered ? "none" : "auto"}
      accessibilityElementsHidden={covered}
      importantForAccessibility={covered ? "no-hide-descendants" : "auto"}
    >
      <Screen edges={["top"]}>{children}</Screen>
    </View>
  );
}
