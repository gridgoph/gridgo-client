import { readFileSync } from "fs";
import { join } from "path";

import { typography } from "@/constants/theme";

/** The style a Text hands to the phone, through React Native's own attribute table. */
function sentToPhone(os: "ios" | "android", style: object) {
  let sent: Record<string, unknown> | null = null;
  jest.isolateModules(() => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    require("react-native").Platform.OS = os;
    require("@/lib/iosTextSlack");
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
  const pixels = Math.ceil(needed * SCALE - 1e-9);
  return f(f((topPixel + pixels) / SCALE) - f(topPixel / SCALE));
}
function lostLastLine(lineHeight: number) {
  let lost = 0;
  for (const lines of [2, 3, 4, 6, 10]) {
    const needed = lines * lineHeight;
    for (let top = 0; top < 4096 * SCALE; top += 1) if (boxHeight(top, needed) < needed) lost += 1;
  }
  return lost;
}

/** Satoshi's own line, from the font files: 1010 up and 240 down per 1000. */
const SATOSHI_LINE = 1.25;

describe("the last line of wrapped text on iPhone", () => {
  // Classes reach a phone without their line height, so this is most of the app.
  it.each(Object.entries(typography))("fits anywhere on the page in %s, at the font's own line", (_step, { fontSize }) => {
    const sent = sentToPhone("ios", { fontSize })?.fontSize as number;
    expect(lostLastLine(fontSize * SATOSHI_LINE)).toBeGreaterThan(0);
    expect(lostLastLine(f(sent) * SATOSHI_LINE)).toBe(0);
    // Far under a pixel, so nothing looks different.
    expect(sent - fontSize).toBeCloseTo(0.001, 6);
  });

  it.each(Object.entries(typography))("fits anywhere on the page in %s, at a set line height", (_step, { lineHeight }) => {
    const sent = sentToPhone("ios", { lineHeight })?.lineHeight as number;
    expect(lostLastLine(lineHeight)).toBeGreaterThan(0);
    expect(lostLastLine(f(sent))).toBe(0);
    expect(sent - lineHeight).toBeCloseTo(0.001, 6);
  });

  it("changes nothing on Android", () => {
    expect(sentToPhone("android", { fontSize: 14, lineHeight: 20 })).toEqual({ fontSize: 14, lineHeight: 20 });
  });

  it("is loaded with the app's first layout", () => {
    expect(readFileSync(join(__dirname, "../../app/_layout.tsx"), "utf8")).toContain('import "@/lib/iosTextSlack";');
  });
});
