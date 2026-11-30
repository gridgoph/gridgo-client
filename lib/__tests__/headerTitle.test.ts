import { headerTitleScale } from "@/lib/headerTitle";

// "Waiting for the shop" beside the Express pill at 360 wide (steering note on #480).
describe("the Express header title", () => {
  it("stays full size while it fits", () => {
    expect(headerTitleScale(0, 188)).toBe(1);
    expect(headerTitleScale(260, 188)).toBe(1);
  });

  it("shrinks just enough to sit whole before the pill, with slack", () => {
    const scale = headerTitleScale(164, 188);
    expect(scale).toBeCloseTo(154 / 188);
    expect(188 * scale).toBeLessThanOrEqual(164 - 8 - 2);
  });

  it("never shrinks below 70%, and lets the ellipsis take a title longer than that", () => {
    expect(headerTitleScale(100, 400)).toBe(0.7);
  });
});
