import { ArrowLeft, ChevronLeft } from "lucide-react-native";
import { Platform } from "react-native";

import { Pressable } from "@/components/Pressable";
import { useThemeColors } from "@/hooks/useTheme";

/** Match the usual stack control when the route has no history to pop. */
export function OrdersBackButton({ onPress }: { onPress: () => void }) {
  const colors = useThemeColors();
  const Back = Platform.OS === "ios" ? ChevronLeft : ArrowLeft;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Back to orders"
      className="gg-touch items-center justify-center"
      hitSlop={4}
    >
      <Back size={24} color={colors.textPrimary} strokeWidth={2} aria-hidden />
    </Pressable>
  );
}
