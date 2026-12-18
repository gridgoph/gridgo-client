import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { KeyboardEvents, useKeyboardState } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { BottomPanel } from "@/components/express/AcceptFirstParts";

// Review of #676, M1: with the keyboard open the avoiding view already pads by
// the keyboard's full height, navigation bar included (edge-to-edge), so the
// 48pt inset under the panel was a dead strip between Send and the keyboard.

const panel = (
  <SafeAreaProvider
    initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 873 }, insets: { top: 24, left: 0, right: 0, bottom: 48 } }}
  >
    <BottomPanel>
      <Text>Send receipt</Text>
    </BottomPanel>
  </SafeAreaProvider>
);

it("looks again once the keyboard has finished opening", async () => {
  await render(panel);
  expect(KeyboardEvents.addListener).toHaveBeenCalledWith("keyboardDidShow", expect.any(Function));
});

// Last in the file: it leaves the keyboard open for anything after it.
it("drops the navigation-bar inset while the keyboard is open", async () => {
  jest.mocked(useKeyboardState).mockImplementation(((select: (state: { isVisible: boolean }) => unknown) =>
    select({ isVisible: true })) as typeof useKeyboardState);
  await render(panel);
  expect(screen.getByTestId("express-bottom-panel")).toHaveStyle({ paddingBottom: 8 });
});
