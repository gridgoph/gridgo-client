import { STEP_LABEL_MIN_SCALE, stepLabelScale } from "@/lib/acceptFirst";

// dev-androidfixes-extras-20261218, item 3: at text 2.0 the pickup PIN screen's
// step line read "Previe…".

describe("stepLabelScale", () => {
  it("leaves the labels alone when each fits its quarter", () => {
    expect(stepLabelScale(76, [30, 45, 42, 22])).toBe(1);
    expect(stepLabelScale(0, [90])).toBe(1);
  });

  it("shrinks all four by what the widest needs", () => {
    // A quarter of a 360pt line is about 76pt; "Preview" at 2.0 needs about 91.
    expect(stepLabelScale(76, [52, 91, 85, 45])).toBeCloseTo(74 / 91);
  });

  it("stops at its floor rather than shrink past reading", () => {
    expect(stepLabelScale(40, [91])).toBe(STEP_LABEL_MIN_SCALE);
  });
});
