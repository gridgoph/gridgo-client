import { ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";

import { ErrorState } from "@/components/ErrorState";
import { PrimaryButton } from "@/components/PrimaryButton";
import { PrintSticker } from "@/components/PrintSticker";
import { Screen } from "@/components/Screen";
import { SecondaryButton } from "@/components/SecondaryButton";
import { ORDERS_TAB } from "@/lib/receipt";

type Props = {
  orderId?: string;
  title: string;
  body: string;
  waiting?: boolean;
  illustration?: "sample" | "receipt" | "wallet" | "certificate";
  showReceipt?: boolean;
  onRetry?: () => void;
};

/** An absent document, a failed read and an incomplete link have different next steps. */
export function OrderDocumentState({ orderId, title, body, waiting, illustration = "receipt", showReceipt, onRetry }: Props) {
  const router = useRouter();
  const toOrder = () => orderId
    ? router.dismissTo({ pathname: "/order/[id]", params: { id: orderId } })
    : router.dismissTo(ORDERS_TAB);
  const OrderButton = onRetry || showReceipt ? SecondaryButton : PrimaryButton;
  return (
    <Screen edges={["left", "right", "bottom"]}>
      <ScrollView contentContainerClassName="gg-page gap-6 pb-8 pt-8">
        {onRetry ? (
          <ErrorState label={title} body={body} onRetry={onRetry} />
        ) : (
          <View className="items-center gap-3">
            <PrintSticker name={waiting ? "clock" : illustration} size={68} />
            <Text accessibilityRole="header" className="text-center text-h2 text-text-primary">{title}</Text>
            <Text className="text-center text-body text-text-secondary">{body}</Text>
          </View>
        )}
        <View className="gap-3">
          {showReceipt && orderId ? (
            <PrimaryButton
              label="View order receipt"
              onPress={() => router.dismissTo({ pathname: "/order/receipt", params: { orderId } })}
            />
          ) : null}
          <OrderButton label={orderId ? "View this order" : "Go to Orders"} onPress={toOrder} />
        </View>
      </ScrollView>
    </Screen>
  );
}
