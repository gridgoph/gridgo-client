import { Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { RECEIVED_DETAILS_SUMMARY } from "@/lib/orderSections";
import { useThemeColors } from "@/hooks/useTheme";

const tabs = ["Status", "Details", "Help"] as const;
export type OrderTab = (typeof tabs)[number];

export function OrderTabs({ selected, onSelect, helpHint, unread, received }: {
  selected: OrderTab;
  onSelect: (tab: OrderTab) => void;
  helpHint: string;
  unread: boolean;
  received: boolean;
}) {
  const colors = useThemeColors();
  const hints = {
    Status: "Order progress and next steps",
    Details: received ? RECEIVED_DETAILS_SUMMARY : "Specifications, artwork and payment",
    Help: helpHint,
  };
  return (
    <View accessibilityRole="tablist" className="flex-row flex-wrap gap-1 rounded-card bg-surface-variant p-1">
      {tabs.map((tab) => {
        const active = selected === tab;
        const message = tab === "Help" && unread;
        return (
          <Pressable
            key={tab}
            accessibilityRole="tab"
            accessibilityLabel={message ? "Help, new shop message" : tab}
            accessibilityState={{ selected: active }}
            accessibilityHint={hints[tab]}
            onPress={() => onSelect(tab)}
            className="gg-touch grow flex-row items-center justify-center gap-1.5 rounded-card px-3 py-2"
            style={({ pressed }) => ({
              backgroundColor: active ? colors.actionYellow : undefined,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text className={active ? "shrink text-button text-action-yellow-on" : "shrink text-button text-text-secondary"}>
              {tab}
            </Text>
            {message ? <View className="h-2 w-2 rounded-pill" style={{ backgroundColor: active ? colors.actionYellowOn : colors.info }} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}
