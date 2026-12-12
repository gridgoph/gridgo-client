import { Gift, Info, X } from "lucide-react-native";
import { Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { useThemeColors } from "@/hooks/useTheme";
import type { InviteNotice } from "@/store/inviteClaim";

/**
 * Home's one-time word on the invite code sent at sign-up (gridgo-api#596):
 * counted, or not counted and why. In the quiet register of the other Home
 * notices. A refusal is not the client's mistake, so it is drawn neutral, not
 * as an error — the account is made either way.
 */
export function InviteClaimNotice({ notice, onDismiss }: { notice: InviteNotice; onDismiss: () => void }) {
  const colors = useThemeColors();
  const counted = notice.title.startsWith("You joined");
  const Icon = counted ? Gift : Info;
  return (
    <View testID="invite-claim-notice" className="gg-card-flush flex-row gap-3 py-4 pl-4 pr-1">
      <View className="items-center justify-center rounded-pill bg-surface-variant" style={{ width: 40, height: 40 }}>
        <Icon size={20} color={colors.textPrimary} strokeWidth={2} aria-hidden />
      </View>
      <View className="min-w-0 flex-1 pt-0.5" accessible accessibilityLabel={`${notice.title}. ${notice.body}`}>
        <Text className="text-body-lg font-bold text-text-primary">{notice.title}</Text>
        <Text className="mt-1 text-body text-text-secondary">{notice.body}</Text>
      </View>
      <Pressable
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel="Dismiss the invite notice"
        hitSlop={4}
        className="gg-touch items-center justify-center"
        style={({ pressed }) => ({ width: 44, height: 44, opacity: pressed ? 0.6 : 1 })}
      >
        <X size={18} color={colors.textMuted} strokeWidth={2} />
      </Pressable>
    </View>
  );
}
