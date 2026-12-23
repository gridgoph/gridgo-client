import { onboardingSteps } from "@/data/onboarding";

/**
 * gridgo-client#159: a job first, the notification ask straight after the
 * tracking preview, the ranking last, and nothing that asks where the client is.
 */
describe("client onboarding sequence", () => {
  it("introduces a print, proof, payment, tracking, alerts and matching", () => {
    expect(onboardingSteps.map((step) => step.id)).toEqual([
      "scheduling",
      "quality",
      "escrow",
      "tracking",
      "notifications",
      "ranking",
    ]);
  });

  it("asks for notifications once, immediately after the tracking preview", () => {
    const kinds = onboardingSteps.map((step) => step.kind);
    expect(kinds.filter((kind) => kind === "notifications")).toHaveLength(1);
    const tracking = onboardingSteps.findIndex((step) => step.id === "tracking");
    expect(onboardingSteps[tracking + 1].kind).toBe("notifications");
  });

  it("opens on features and ends on the ranking", () => {
    expect(onboardingSteps[0].kind).toBe("feature");
    expect(onboardingSteps[onboardingSteps.length - 1].kind).toBe("ranking");
    expect(onboardingSteps.filter((step) => step.kind === "feature")).toHaveLength(4);
  });

  it("has no location or address step, and no copy asking for one", () => {
    const kinds = onboardingSteps.map((step) => step.kind as string);
    expect(kinds).not.toContain("location");
    expect(kinds).not.toContain("address");
    for (const step of onboardingSteps) {
      expect(step.title).not.toMatch(/location|address|where are you/i);
    }
  });

  it("keeps each screen to one short heading and a compact explanation", () => {
    for (const step of onboardingSteps) {
      expect(step.title.length).toBeLessThanOrEqual(28);
      expect(step.body.length).toBeLessThanOrEqual(115);
    }
  });

  it("promises no ETA on the tracking page — GRIDGO publishes none", () => {
    const tracking = onboardingSteps.find((step) => step.id === "tracking");
    expect(tracking?.body).not.toMatch(/\bETA\b|arrival time/i);
  });
});
