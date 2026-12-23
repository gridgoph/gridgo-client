import { act, render, screen } from "@testing-library/react-native";
import { StyleSheet, Text, type ViewStyle } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { Sheet } from "@/components/Sheet";

/**
 * Reanimated drops a finished animation's values when JavaScript was held up
 * for two seconds, as it is while Home loads. The next React render then draws
 * the sheet from React's own style, so that style has to say "open" as well:
 * otherwise the sheet goes back off screen while its window still takes taps.
 */

/** The style React itself holds for a view, without what Reanimated adds. */
function reactStyle(host: { props: Record<string, unknown> }): ViewStyle {
  return StyleSheet.flatten(host.props.jestInlineStyle as ViewStyle) ?? {};
}

const sheet = (open: boolean, onClose = jest.fn()) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
    <Sheet open={open} onClose={onClose} title="Update completed">
      <Text>Done</Text>
    </Sheet>
  </SafeAreaProvider>
);
const panel = () => screen.getByLabelText("Update completed");
const scrim = () => screen.getByLabelText("Close Update completed", { includeHiddenElements: true }).parent!;
const pass = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

it("is open in React's own style once it has slid in, and unmounted once it has slid out", async () => {
  const onClose = jest.fn();
  const view = await render(sheet(true, onClose));
  // Still on its way in: React must not draw it at rest early.
  expect(reactStyle(panel()).transform).toBeUndefined();

  await pass(3000);
  expect(reactStyle(panel()).transform).toEqual([{ translateY: 0 }]);
  expect(reactStyle(scrim()).opacity).toBe(1);

  await view.rerender(sheet(false, onClose));
  await pass(1000);
  expect(screen.queryByLabelText("Update completed")).toBeNull();
  expect(onClose).toHaveBeenCalledTimes(1);

  // Opened again: it slides in from below as it did the first time.
  await view.rerender(sheet(true, onClose));
  expect(reactStyle(panel()).transform).toBeUndefined();
  await pass(3000);
  expect(reactStyle(panel()).transform).toEqual([{ translateY: 0 }]);
});
