import { Image } from "expo-image";
import { Text, useWindowDimensions, View } from "react-native";
import Animated, { Easing, FadeInDown, ReduceMotion } from "react-native-reanimated";

import { FormScreen } from "@/components/FormScreen";
import { Pressable } from "@/components/Pressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { images } from "@/constants/images";
import { motion, spacing } from "@/constants/theme";
import { useThemeName } from "@/hooks/useTheme";

const enter = FadeInDown.duration(motion.slow)
  .withInitialValues({ opacity: 0, transform: [{ translateY: spacing.sm }] })
  .easing(Easing.out(Easing.cubic))
  .reduceMotion(ReduceMotion.System);

type Props = {
  onStart: () => void;
  onHome: () => void;
};

export function EmptyCheckout({ onStart, onHome }: Props) {
  const theme = useThemeName();
  const { width, height } = useWindowDimensions();

  return (
    <FormScreen contentContainerStyle={{ flexGrow: 1 }}>
      <Animated.View entering={enter} aria-hidden>
        <Image
          source={images.emptyCheckout[theme]}
          contentFit="cover"
          contentPosition="bottom"
          style={{ height: Math.min(width, height * 0.52) }}
        />
      </Animated.View>
      <View className="gg-page grow justify-evenly gap-8 pb-4 pt-4">
        <View className="gap-2">
          <Text accessibilityRole="header" className="text-center text-h1 text-text-primary">
            Nothing to print yet
          </Text>
          <Text className="text-center text-body-lg text-text-secondary">
            Choose a product to get started.
          </Text>
        </View>
        <View className="w-full max-w-md self-center gap-2">
          <PrimaryButton label="Start a print job" onPress={onStart} />
          <Pressable
            accessibilityRole="button"
            onPress={onHome}
            className="gg-touch items-center justify-center"
            style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
          >
            <Text className="text-button text-text-secondary">Go to Home</Text>
          </Pressable>
        </View>
      </View>
    </FormScreen>
  );
}
