import { actionBelow, keepInViewOffset } from "@/lib/panelKeyboard";

// dev-androidfixes-extras-20261218, item 3: with Gboard open the reference
// field showed and Send did not (text 1.0), Send was clipped (1.35), and after
// a refocus Send was gone (2.0). The field alone was being kept in view.

const field = { top: 400, bottom: 448 };
const send = { top: 520, bottom: 568 };

describe("keepInViewOffset", () => {
  it("shows the field and the whole Send button under it", () => {
    // 568 + 12 gap − 200 showing: Send's bottom edge clears the keyboard.
    expect(keepInViewOffset({ offset: 0, viewport: 200, field, action: send })).toBe(380);
  });

  it("puts the field first when the two do not fit together", () => {
    expect(keepInViewOffset({ offset: 0, viewport: 120, field, action: send })).toBe(388);
  });

  it("stays put when both already show", () => {
    expect(keepInViewOffset({ offset: 380, viewport: 200, field, action: send })).toBeNull();
    expect(keepInViewOffset({ offset: 0, viewport: 700, field, action: send })).toBeNull();
  });

  it("brings the field back down into view when the panel is scrolled past it", () => {
    expect(keepInViewOffset({ offset: 600, viewport: 200, field, action: send })).toBe(388);
  });

  it("keeps the field alone when nothing follows it, or nothing is measured", () => {
    expect(keepInViewOffset({ offset: 0, viewport: 200, field })).toBe(260);
    expect(keepInViewOffset({ offset: 0, viewport: 0, field, action: send })).toBeNull();
  });
});

describe("actionBelow", () => {
  it("takes the nearest action under the field, never one above it", () => {
    const above = { top: 100, bottom: 148 };
    const far = { top: 900, bottom: 948 };
    expect(actionBelow(field, [far, above, null, send])).toEqual(send);
    expect(actionBelow(field, [above])).toBeNull();
  });
});
