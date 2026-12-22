import { Platform, StyleSheet } from "react-native";

/**
 * Keeps the last line of a wrapped Text on iPhone.
 *
 * React Native 0.86 rounds a text box in single precision, so on a 3x screen
 * the box can come out a hair shorter than the lines it was measured for
 * (47.99999 for three 16 pt lines). iOS then leaves out the line that no longer
 * fits and runs its words off the edge of the line above. Whether it happens
 * depends on where the text lands on the page, not on its words or its font.
 *
 * A line height a hair over whole points makes the measured box round up to
 * the next pixel, which leaves room for that error. It covers every line
 * height, from a class or from a style. Android and web are left alone.
 *
 * Remove this with React Native 0.88.1 or later, where the rounding is fixed:
 * https://github.com/react/react-native/issues/58970
 */
export const LINE_HEIGHT_SLACK = 0.001;

export function withLineHeightSlack(lineHeight: unknown): unknown {
  return typeof lineHeight === "number" && lineHeight > 0 ? lineHeight + LINE_HEIGHT_SLACK : lineHeight;
}

if (Platform.OS === "ios") StyleSheet.setStyleAttributePreprocessor("lineHeight", withLineHeightSlack);
