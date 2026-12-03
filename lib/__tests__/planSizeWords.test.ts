import { NO_PLAN_PRICES, noPlanPrices } from "@/components/express/PreviewSettings";
import { filePaperName, planPageWords } from "@/lib/express";
import { planSheetWords } from "@/lib/expressPreview";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));

const INCH = 25_400;

// UX review C-11: Files said "762 × 508 mm" and Preview "20 × 30 in" for one
// landscape plan. Both now say the size in inches, the way the page lies.
describe("a plan's size, in one unit on both steps", () => {
  it("reads a plan-sized file in inches with its orientation", () => {
    expect(planPageWords({ widthMilli: 30 * INCH, heightMilli: 20 * INCH })).toBe("30 × 20 in · landscape");
    expect(filePaperName({ widthMilli: 30 * INCH, heightMilli: 20 * INCH } as never)).toBe("30 × 20 in · landscape");
    expect(planPageWords({ widthMilli: 24 * INCH, heightMilli: 36 * INCH })).toBe("24 × 36 in · portrait");
  });

  it("leaves smaller or metric pages in millimetres", () => {
    expect(planPageWords({ widthMilli: 210_000, heightMilli: 297_000 })).toBeNull();
    expect(filePaperName({ widthMilli: 500_000, heightMilli: 700_000 } as never)).toBe("500 × 700 mm");
  });

  it("writes the chosen plan size the way the page lies on Preview", () => {
    expect(planSheetWords("20x30", true)).toBe("30 × 20 in · landscape");
    expect(planSheetWords("20x30", false)).toBe("20 × 30 in · portrait");
  });
});

describe("plan prices that never come", () => {
  it("says once that no shop prices plans near the client", () => {
    const none = { status: "ready", minor: null } as const;
    expect(noPlanPrices({ whiteprint: none, blue_ink: { status: "error" }, blue_paper: none })).toBe(true);
    expect(NO_PLAN_PRICES).toBe("No shop prices plans near you right now");
  });

  it("keeps each card's own price while any is still loading or priced", () => {
    expect(noPlanPrices({ whiteprint: { status: "loading" }, blue_ink: { status: "error" }, blue_paper: { status: "error" } })).toBe(false);
    expect(noPlanPrices({ whiteprint: { status: "ready", minor: 4050 }, blue_ink: { status: "error" }, blue_paper: { status: "error" } })).toBe(false);
  });
});
