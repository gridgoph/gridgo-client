import { useRouter } from "expo-router";
import { Text } from "react-native";

import { Pressable } from "@/components/Pressable";
import { QuickActionIcon } from "@/components/QuickActionIcon";

/** The shop's order conversation. The calls endpoint is reserved and has no provider. */
export function ShopMessageButton({ orderId, label = "Message the shop" }: { orderId: string; label?: string }) {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/order/shop-chat", params: { orderId } })}
      accessibilityRole="button"
      accessibilityLabel={label}
      className="min-h-12 flex-row items-center justify-center gap-2 rounded-field border border-outline bg-surface px-3 py-2"
    >
      <QuickActionIcon name="chat" disabled={false} size={28} />
      <Text className="min-w-0 shrink text-center text-button text-text-primary">{label}</Text>
    </Pressable>
  );
}
