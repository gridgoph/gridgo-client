import { readFileSync } from "fs";
import { join } from "path";

import { typography } from "@/constants/theme";

/** The style a Text hands to the phone, through React Native's own attribute table. */
function sentToPhone(os: "ios" | "android", style: object) {
  let sent: Record<string, unknown> | null = null;
  jest.isolateModules(() => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    require("react-native").Platform.OS = os;
    require("@/lib/iosTextLineHeight");
    jest.requireActual("react-native/Libraries/Text/TextNativeComponent");
    const { get } = require("react-native/Libraries/Renderer/shims/ReactNativeViewConfigRegistry");
    const { create } = require("react-native/Libraries/ReactNative/ReactFabricPublicInstance/ReactNativeAttributePayload");
    /* eslint-enable @typescript-eslint/no-require-imports */
    sent = create({ style }, get("RCTText").validAttributes);
  });
  return sent as Record<string, unknown> | null;
}

// What React Native 0.86 does with a text box on a 3x iPhone: the measured
// height goes up to a whole pixel, then the box is the difference of its two
// edges, each kept in single precision.
const f = Math.fround;
const SCALE = 3;
function boxHeight(topPixel: number, needed: number) {
  const pixels = Math.ceil(needed * SCALE);
  return f(f((topPixel + pixels) / SCALE) - f(topPixel / SCALE));
}
function lostLastLine(lineHeight: number) {
  let lost = 0;
  for (const lines of [2, 3, 4, 6, 10]) {
    const needed = lines * f(lineHeight);
    for (let top = 0; top < 4096 * SCALE; top += 1) if (boxHeight(top, needed) < needed) lost += 1;
  }
  return lost;
}

describe("the last line of wrapped text on iPhone", () => {
  it.each(Object.entries(typography))("fits its box anywhere on the page in %s", (_step, { lineHeight }) => {
    const sent = sentToPhone("ios", { lineHeight })?.lineHeight as number;
    expect(lostLastLine(lineHeight)).toBeGreaterThan(0);
    expect(lostLastLine(sent)).toBe(0);
    // Under a pixel in total, so the design's rhythm stays.
    expect(sent - lineHeight).toBeCloseTo(0.001, 6);
  });

  it("leaves text without a line height alone", () => {
    expect(sentToPhone("ios", { fontSize: 14 })).toEqual({ fontSize: 14 });
  });

  it("changes nothing on Android", () => {
    expect(sentToPhone("android", { fontSize: 14, lineHeight: 20 })).toEqual({ fontSize: 14, lineHeight: 20 });
  });

  it("is loaded with the app's first layout", () => {
    expect(readFileSync(join(__dirname, "../../app/_layout.tsx"), "utf8")).toContain('import "@/lib/iosTextLineHeight";');
  });
});
