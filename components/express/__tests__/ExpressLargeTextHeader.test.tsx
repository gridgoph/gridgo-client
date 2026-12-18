import { render, screen } from "@testing-library/react-native";
import { useWindowDimensions } from "react-native";

import { ExpressHeaderPill } from "@/components/express/ExpressChrome";
import { pinTitle } from "@/components/express/PickupPinScreens";
import { expressPillCompact } from "@/lib/headerTitle";

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 360, height: 800, scale: 2, fontScale: 1 })),
}));

const setFontScale = (fontScale: number) =>
  (useWindowDimensions as jest.Mock).mockReturnValue({ width: 360, height: 800, scale: 2, fontScale });

/**
 * Android QA, 18 Dec, at text 2.0: the pickup PIN header read "On m…" beside the
 * EXPRESS pill and the bell. From 1.3 the pill is the bolt alone and the ready
 * stage says "Ready", so the title keeps its words. Text 1.0 is unchanged.
 */
describe("Express header at large text", () => {
  it("keeps the full pill and titles at ordinary sizes", async () => {
    setFontScale(1);
    await render(<ExpressHeaderPill />);
    expect(screen.getByText("EXPRESS")).toBeTruthy();
    expect(pinTitle("ready", 1)).toBe("Ready for pickup");
    expect(pinTitle("on_my_way", 1)).toBe("On my way");
    expect(expressPillCompact(1.29)).toBe(false);
  });

  it("shrinks the pill to its bolt and shortens the ready title from 1.3", async () => {
    setFontScale(2);
    await render(<ExpressHeaderPill />);
    expect(screen.queryByText("EXPRESS")).toBeNull();
    expect(screen.getByLabelText("Express")).toBeTruthy();
    expect(pinTitle("ready", 1.35)).toBe("Ready");
    expect(pinTitle("on_my_way", 2)).toBe("On my way");
  });
});
