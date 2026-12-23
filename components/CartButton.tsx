import { HeaderIconButton } from "@/components/HeaderIconButton";

type Props = {
  count: number;
  onPress: () => void;
};

/** The empty bag still opens Checkout. */
export function CartButton({ count, onPress }: Props) {
  return (
    <HeaderIconButton
      icon="bag"
      count={count}
      onPress={onPress}
      accessibilityLabel={
        count === 0
          ? "Your order, empty"
          : count === 1
            ? "Your order, 1 item"
            : `Your order, ${count} items`
      }
    />
  );
}
