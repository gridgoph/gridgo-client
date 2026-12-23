import { Platform, StyleSheet } from "react-native";

/**
 * Keeps the last line of a wrapped Text on iPhone.
 *
 * React Native 0.86 rounds a text box in single precision, so on a 3x screen
 * the box can come out a hair shorter than the lines it was measured for
 * (44.99999 for three 15 pt lines). iOS then leaves out the line that no longer
 * fits and runs its words off the edge of the line above. It happens to lines
 * that fill whole pixels, at some places on the page. Satoshi's own line is
 * exactly 1.25 times its size, so most of our type does.
 *
 * A size a hair over makes the measured box round up to the next pixel, which
 * leaves room for that error. The font size covers text that uses the font's
 * own line; the line height covers text that sets one. Android and web are
 * left alone.
 *
 * Remove this with React Native 0.88.1 or later, where the rounding is fixed:
 * https://github.com/react/react-native/issues/58970
 */
const SLACK = 0.001;

function withSlack(size: unknown): unknown {
  return typeof size === "number" && size > 0 ? size + SLACK : size;
}

if (Platform.OS === "ios") {
  StyleSheet.setStyleAttributePreprocessor("fontSize", withSlack);
  StyleSheet.setStyleAttributePreprocessor("lineHeight", withSlack);
}
