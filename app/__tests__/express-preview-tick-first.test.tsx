import { fireEvent, screen } from "@testing-library/react-native";

import { PreviewFooter, PreviewStep } from "@/components/express/PreviewStep";
import { renderScreen } from "@/test/renderScreen";
import { seedPreview } from "@/test/expressPreviewFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressPreview: jest.fn(async () => []),
  readExpressPrinters: jest.fn(async () => ({ shops: [], sort: "nearby", expanded: false, expandedZones: [], expansionReason: null, fareBands: [] })),
  getFile: jest.fn(() => new Promise(() => undefined)),
  getPagePreviewUrl: jest.fn(() => new Promise(() => undefined)),
}));

// Production run 1210N: "Choose who prints it" did nothing before "Looks right" was ticked, with no hint why.
// One press in this file.
it("says to tick Looks right when the continue button is tapped first, and does not continue", async () => {
  seedPreview({ view: "settings", pages: [{ page: 1, strongColourBps: 0, measuredTier: "bw" }] });
  const onContinue = jest.fn();
  await renderScreen(
    <>
      <PreviewStep />
      <PreviewFooter onContinue={onContinue} />
    </>,
  );
  expect(screen.queryByText("Tick Looks right first.")).toBeNull();
  const button = screen.getByRole("button", { name: "Choose who prints it" });
  // Not announced as disabled: TalkBack and VoiceOver can activate it and hear why it waits.
  expect(button.props.accessibilityState?.disabled).not.toBe(true);
  expect(button.props.accessibilityHint).toBe("Tick Looks right first.");
  // Operable, so drawn readable: a secondary button in primary ink, never the faded 38% primary.
  expect(button.props.className).toContain("gg-btn-secondary");
  expect(button.props.className).toContain("h-auto");
  expect(button.props.className).toContain("min-h-11");
  expect(button.props.className).not.toContain("gg-disabled");
  expect(screen.getByText("Choose who prints it").props.className).toContain("text-text-primary");
  fireEvent.press(button);
  const hint = await screen.findByText("Tick Looks right first.");
  // Primary ink, never the amber warning hue (under 4.5:1 on white).
  expect(hint.props.className).toContain("text-text-primary");
  expect(hint.props.className).not.toContain("text-warning");
  expect(onContinue).not.toHaveBeenCalled();
});
