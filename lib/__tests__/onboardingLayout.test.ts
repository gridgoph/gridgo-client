import { readFileSync } from "node:fs";
import { join } from "node:path";

/** One drawing follows the page position, and the position belongs to the screen. */
describe("onboarding layout contract", () => {
  const source = readFileSync(join(__dirname, "../../app/onboarding.tsx"), "utf8");
  const journey = readFileSync(join(__dirname, "../../components/onboarding/PrintJourney.tsx"), "utf8");

  it("keeps one shared scene behind the full-height pages", () => {
    expect(source.match(/<PrintJourney\b/g)).toHaveLength(1);
    expect(source).toMatch(/<PrintJourney position=\{position\}/);
    expect(source).toContain("estimatePagerHeight");
    expect(source).not.toContain("StyleSheet.absoluteFillObject");
  });

  it("stands still under reduced motion", () => {
    expect(source).toContain("reducedMotion ? next : withTiming");
    expect(journey).toContain("const alive = !reduced");
  });

  it("exits through the explicit returnTo map, not history alone", () => {
    expect(source).toContain("resolveOnboardingDismissTarget");
    expect(source).toContain("returnTo");
  });

  it("never asks where the client is (gridgo-client#159)", () => {
    const sources = [
      source,
      readFileSync(join(__dirname, "../../data/onboarding.ts"), "utf8"),
      readFileSync(join(__dirname, "../onboardingFlow.ts"), "utf8"),
      readFileSync(join(__dirname, "../../components/onboarding/PrintPicker.tsx"), "utf8"),
      journey,
    ];
    for (const text of sources) {
      expect(text).not.toMatch(/expo-location|deviceLocation|ForegroundPermissions/);
      expect(text).not.toMatch(/TextInput|TextField|PinPicker|DropoffLocator/);
    }
  });

  it("raises the notification dialog from a tap, never on mount", () => {
    expect(source).not.toContain("requestPermissionsAsync");
    expect(source).toMatch(/async function enableNotifications\(\)/);
  });
});

