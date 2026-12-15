import { useRouter } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";
import { useThemeColors } from "@/hooks/useTheme";
import type { PendingRequest } from "@/lib/serviceOrderApi";
import { requestPath, requestState } from "@/lib/serviceRequests";

export function RequestRow({ request, onPress, disabled }: {
  request: PendingRequest;
  onPress?: () => void;
  disabled?: boolean;
}) {
  const router = useRouter();
  const colors = useThemeColors();
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress ?? (() => router.push(requestPath(request)))}
      className="min-h-14 flex-row items-center gap-2 px-4 py-2">
      <View className="min-w-0 flex-1">
        <Text className="text-caption text-text-secondary" numberOfLines={1}>{request.summary}</Text>
        <Text className="text-body font-bold text-text-primary">{requestState(request)}</Text>
      </View>
      <ChevronRight size={18} color={colors.textSecondary} aria-hidden />
    </Pressable>
  );
}
