import { cleanup, fireEvent, render, screen } from "@testing-library/react-native";
import { FadeInDown, ReduceMotion } from "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { EmptyCheckout } from "@/components/EmptyCheckout";
import { motion } from "@/constants/theme";

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

function renderEmptyCheckout(
  onStart: () => void = jest.fn(),
  onHome: () => void = jest.fn(),
) {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <EmptyCheckout onStart={onStart} onHome={onHome} />
    </SafeAreaProvider>,
  );
}

afterEach(async () => {
  await cleanup();
});

describe("EmptyCheckout", () => {
  it("uses predefined FadeInDown without initialValues so Reanimated web keeps the illustration in flow", async () => {
    const view = await renderEmptyCheckout();
    const animated = view.root?.queryAll(
      (node) => node.props["aria-hidden"] === true && node.props.entering !== undefined,
    )[0];

    expect(animated).toBeDefined();
    const entering = animated?.props.entering;
    expect(entering).toBeInstanceOf(FadeInDown);
    // Reanimated 4.5.1 web treats entering animations with `withInitialValues`
    // as unnamed custom keyframes and runs `setElementPosition` (`position: absolute`)
    // during cleanup, letting the copy below slide over the illustration.
    expect((entering as FadeInDown).initialValues).toBeUndefined();
    expect((entering as FadeInDown).durationV).toBe(motion.slow);
    expect((entering as FadeInDown).easingV).toBeDefined();
    expect((entering as FadeInDown).reduceMotionV).toBe(ReduceMotion.System);
  });

  it("shows the empty state copy and wires both actions", async () => {
    const onStart = jest.fn();
    const onHome = jest.fn();
    await renderEmptyCheckout(onStart, onHome);

    expect(screen.getByText("Your bag is empty")).toBeTruthy();
    expect(screen.getByText("Choose what to print, then review your order here.")).toBeTruthy();

    await fireEvent.press(screen.getByText("Browse products"));
    await fireEvent.press(screen.getByText("Go to Home"));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onHome).toHaveBeenCalledTimes(1);
  });
});
