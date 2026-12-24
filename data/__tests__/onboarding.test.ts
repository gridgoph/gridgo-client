import { onboardingSteps } from "@/data/onboarding";

/**
 * gridgo-client#159: a print first, the notification ask straight after the
 * ride, the ranking, then its result, and nothing that asks where the client is.
 */
describe("client onboarding sequence", () => {
  it("asks for a print, then shows proof, payment, ride, alerts, matching and the result", () => {
    expect(onboardingSteps.map((step) => step.id)).toEqual([
      "pick",
      "check",
      "pay",
      "ride",
      "notifications",
      "ranking",
      "result",
    ]);
  });

  it("asks for notifications once, immediately after the ride", () => {
    const kinds = onboardingSteps.map((step) => step.kind);
    expect(kinds.filter((kind) => kind === "notifications")).toHaveLength(1);
    const ride = onboardingSteps.findIndex((step) => step.id === "ride");
    expect(onboardingSteps[ride + 1].kind).toBe("notifications");
  });

  it("asks one question first and ends on what the answers made", () => {
    expect(onboardingSteps[0].kind).toBe("pick");
    expect(onboardingSteps.slice(-2).map((step) => step.kind)).toEqual(["ranking", "result"]);
    expect(onboardingSteps.filter((step) => step.kind === "feature")).toHaveLength(3);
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
      expect(step.title.length).toBeLessThanOrEqual(32);
      expect(step.body.length).toBeLessThanOrEqual(115);
    }
  });

  it("promises no ETA on the ride page — GRIDGO publishes none", () => {
    const ride = onboardingSteps.find((step) => step.id === "ride");
    expect(ride?.body).not.toMatch(/\bETA\b|arrival time/i);
  });
});
