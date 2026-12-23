import { Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { RatingStar } from "@/components/icons/RatingStar";
import { starWord } from "@/lib/rating";

type Props = {
  /** 0 when nothing has been chosen yet. */
  value: number;
  onChange: (stars: number) => void;
  label: string;
  disabled?: boolean;
  /** Express uses different score descriptions and one score for the whole order. */
  describe?: (score: number) => string;
  single?: boolean;
  /** A tight question can display the chosen word beside its own heading. */
  showValue?: boolean;
};

/** Five separate targets. Only the chosen score is checked even though all earlier stars are filled. */
export function StarRating({
  value, onChange, label, disabled = false, describe = starWord, single = false, showValue = true,
}: Props) {
  return (
    <View className="w-full items-center">
      <View
        className="w-full max-w-80 flex-row items-center"
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
      >
        {[1, 2, 3, 4, 5].map((star) => (
          <Pressable
            key={star}
            onPress={() => onChange(star)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ checked: star === value, disabled }}
            accessibilityLabel={`${single ? "" : label + ": "}${star} ${star === 1 ? "star" : "stars"}, ${describe(star)}`}
            className="min-h-12 flex-1 items-center justify-center active:opacity-60"
          >
            <RatingStar filled={star <= value} size={single ? 38 : 32} />
          </Pressable>
        ))}
      </View>
      {showValue && value > 0 ? (
        <Text className="text-center text-body font-medium text-text-primary" aria-hidden>
          {describe(value)}
        </Text>
      ) : null}
    </View>
  );
}
