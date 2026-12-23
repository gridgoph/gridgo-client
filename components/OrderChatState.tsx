import { Stack, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { ScrollView, Text, View } from "react-native";

import { ChatTitle } from "@/components/ChatTitle";
import { Pressable } from "@/components/Pressable";
import { useThemeColors } from "@/hooks/useTheme";
import { PrintSticker } from "@/components/PrintSticker";
import { Screen } from "@/components/Screen";
import { SecondaryButton } from "@/components/SecondaryButton";

/** A notification or deep link may have Home behind it. An explicit order action always goes to that order. */
export function useOrderChatNavigation(orderId?: string) {
  const router = useRouter();
  const colors = useThemeColors();
  const openOrder = () => {
    if (orderId) router.dismissTo({ pathname: "/order/[id]", params: { id: orderId } });
    else router.replace("/(tabs)/orders");
  };
  const headerEscape = !router.canGoBack() ? (
    <Stack.Screen options={{
      headerLeft: () => (
        <Pressable
          onPress={openOrder}
          accessibilityRole="button"
          accessibilityLabel={orderId ? "Back to the order" : "Back to Orders"}
          className="gg-touch h-11 w-11 items-center justify-center"
        >
          <ChevronLeft size={24} color={colors.textPrimary} strokeWidth={2} aria-hidden />
        </Pressable>
      ),
    }} />
  ) : null;
  return { openOrder, headerEscape };
}

export function ChatIntro({ title, body }: { title: string; body: string }) {
  return (
    <View className="items-center gap-2 px-4 py-4">
      <Text accessibilityRole="header" className="text-center text-h3 font-bold text-text-primary">{title}</Text>
      <Text className="text-center text-body text-text-secondary">{body}</Text>
    </View>
  );
}

/** A single explanation where no conversation is available. Keep the action beside it at large type. */
export function OrderChatState({ peer, title, body, waiting, onOpenOrder }: {
  peer: "shop" | "rider";
  title: string;
  body: string;
  waiting?: boolean;
  onOpenOrder: () => void;
}) {
  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen options={{
        headerTitle: () => peer === "shop"
          ? <ChatTitle icon="start" name="Print shop" />
          : <ChatTitle icon="track" name="Your rider" />,
      }} />
      <ScrollView className="flex-1" contentContainerClassName="gg-page grow items-center justify-center py-8">
        <PrintSticker name={waiting ? "clock" : "shield"} size={64} />
        <ChatIntro title={title} body={body} />
        <View className="mt-2 w-full max-w-xs">
          <SecondaryButton label="View order" onPress={onOpenOrder} />
        </View>
      </ScrollView>
    </Screen>
  );
}
