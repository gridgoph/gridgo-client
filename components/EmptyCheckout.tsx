import { LayoutGrid } from "lucide-react-native";
import { Text, useWindowDimensions, View } from "react-native";
import Animated, { Easing, FadeInDown, ReduceMotion } from "react-native-reanimated";

import { EmptyCheckoutArt } from "@/components/EmptyCheckoutArt";
import { FormScreen } from "@/components/FormScreen";
import { Pressable } from "@/components/Pressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { motion } from "@/constants/theme";
import { useThemeColors } from "@/hooks/useTheme";

const enter = FadeInDown.duration(motion.slow)
  .easing(Easing.out(Easing.cubic))
  .reduceMotion(ReduceMotion.System);

type Props = {
  onStart: () => void;
  onHome: () => void;
};

export function EmptyCheckout({ onStart, onHome }: Props) {
  const colors = useThemeColors();
  const { height, fontScale } = useWindowDimensions();
  const compact = height / fontScale < 650;

  return (
    <FormScreen overScrollMode="never" contentContainerStyle={{ flexGrow: 1 }}>
      <View className="gg-page grow items-center justify-center py-6">
        <Animated.View
          entering={enter}
          className={compact ? "h-36 w-full" : "h-56 w-full"}
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <EmptyCheckoutArt />
        </Animated.View>
        <Text accessibilityRole="header" className="mt-6 text-center text-display text-text-primary">
          Your bag is empty
        </Text>
        <Text className="mt-2 max-w-64 text-center text-body-lg text-text-secondary" textBreakStrategy="balanced">
          Choose what to print, then review your order here.
        </Text>
        <View className="mt-8 w-full max-w-xs gap-2">
          <PrimaryButton
            label="Browse products"
            icon={<LayoutGrid size={18} color={colors.actionYellowOn} />}
            onPress={onStart}
            tall
          />
          <Pressable
            accessibilityRole="button"
            onPress={onHome}
            className="gg-touch items-center justify-center"
            style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
          >
            <Text className="text-center text-button text-text-secondary">Go to Home</Text>
          </Pressable>
        </View>
      </View>
    </FormScreen>
  );
}
