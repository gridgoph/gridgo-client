import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Text, View } from "react-native";

import { SecondaryButton } from "@/components/SecondaryButton";
import { formatPhp, openSupportChatThread } from "@/lib/api";
import { chatThreadRoute } from "@/lib/chatThreads";
import { userFacingError } from "@/lib/copy";
import { receiptIsShort, receiptSupportMessage } from "@/lib/totalChanged";
import { useSupportChatStore } from "@/store/supportChat";

/**
 * A receipt added for one amount while another is now due. For less than is
 * due, GRIDGO has no way to take the rest with this order, so the client says
 * whether the money already left: nobody is asked to pay the whole amount twice.
 */
export function ReceiptAmountNote({
  sentMinor,
  dueMinor,
  reference,
  onPayNew,
  disabled,
}: {
  sentMinor: number | null;
  dueMinor: number | null;
  reference: string;
  /** Opens the QR for the new amount. */
  onPayNew: () => void;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  if (sentMinor == null || dueMinor == null || sentMinor === dueMinor) return null;
  if (!receiptIsShort(sentMinor, dueMinor)) {
    return (
      <Text className="text-body text-text-secondary" accessibilityLiveRegion="polite">
        Your receipt is for {formatPhp(sentMinor)}, more than the {formatPhp(dueMinor)} now due. You can use it for this order. GRIDGO checks the extra.
      </Text>
    );
  }

  const messageGridgo = async () => {
    if (busy.current) return;
    busy.current = true;
    setOpening(true);
    setError(null);
    try {
      const { thread } = await openSupportChatThread();
      // Held in memory, not in the link: it carries the payment reference. The client sends it.
      useSupportChatStore.getState().setOpener(receiptSupportMessage(sentMinor, dueMinor, reference));
      router.push(chatThreadRoute(thread.id));
    } catch (failure) {
      setError(userFacingError(failure, "Couldn’t open the chat. Try again."));
    } finally {
      busy.current = false;
      setOpening(false);
    }
  };

  return (
    <View className="gg-card gap-3">
      <Text className="text-body text-text-primary" accessibilityRole="alert">
        Your receipt is for {formatPhp(sentMinor)}. {formatPhp(dueMinor)} is now due, so {formatPhp(dueMinor - sentMinor)} is still to pay.
      </Text>
      <View className="gap-1">
        <SecondaryButton label={opening ? "Opening…" : "I have already paid"} disabled={disabled || opening} onPress={() => void messageGridgo()} />
        <Text className="text-caption text-text-secondary">Don’t pay again. Message GRIDGO. Your order stays in your basket.</Text>
        {error ? <Text className="text-caption text-error" accessibilityRole="alert">{error}</Text> : null}
      </View>
      <View className="gap-1">
        <SecondaryButton label="I have not paid yet" disabled={disabled} onPress={onPayNew} />
        <Text className="text-caption text-text-secondary">Pay {formatPhp(dueMinor)}, then replace the screenshot and reference.</Text>
      </View>
    </View>
  );
}
