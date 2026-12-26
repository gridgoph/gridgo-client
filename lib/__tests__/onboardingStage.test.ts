import {
  ONBOARDING_CHROME_FOOTER,
  ONBOARDING_CHROME_HEADER,
  estimatePagerHeight,
  sceneHeight,
  settlePage,
} from "@/lib/onboardingStage";

describe("the onboarding pager estimate", () => {
  it("gives the first frame a pager height so the copy is not at the top", () => {
    const estimated = estimatePagerHeight(892, 47, 48);
    expect(estimated).toBe(
      892 - 47 - 48 - ONBOARDING_CHROME_HEADER - ONBOARDING_CHROME_FOOTER,
    );
    expect(estimated).toBeGreaterThan(400);
  });

  it("reports nothing while the window is still unmeasured", () => {
    expect(estimatePagerHeight(0, 47, 48)).toBe(0);
    expect(estimatePagerHeight(-100, 47, 48)).toBe(0);
  });
});

describe("the page a swipe settles on", () => {
  it("turns one page for a long drag or a short flick, and none for a nudge", () => {
    expect(settlePage(2, -200, 0, 390, 6)).toBe(3);
    expect(settlePage(2, -30, -1200, 390, 6)).toBe(3);
    expect(settlePage(2, 200, 0, 390, 6)).toBe(1);
    expect(settlePage(2, -40, 0, 390, 6)).toBe(2);
    expect(settlePage(2, -900, -5000, 390, 6)).toBe(3);
  });

  it("stays inside the pages that are open", () => {
    expect(settlePage(0, 300, 0, 390, 5)).toBe(0);
    expect(settlePage(5, -300, 0, 390, 5)).toBe(5);
  });
});

describe("the scene's height", () => {
  it("fills what the words leave", () => {
    expect(sceneHeight(420, 160, 320)).toBe(260);
    expect(sceneHeight(900, 160, 320)).toBe(448);
  });

  it("keeps a third of the page when large text needs the rest", () => {
    expect(sceneHeight(420, 400, 320)).toBe(143);
  });
});
