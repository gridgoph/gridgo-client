import { fireEvent, screen } from "@testing-library/react-native";

import { PreviewStep } from "@/components/express/PreviewStep";
import { renderScreen } from "@/test/renderScreen";
import { seedPreview } from "@/test/expressPreviewFixtures";
import { useExpress } from "@/store/express";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressPreview: jest.fn(async () => []),
  readExpressPrinters: jest.fn(async () => ({ shops: [], sort: "nearby", expanded: false, expandedZones: [], expansionReason: null, fareBands: [] })),
  getFile: jest.fn(() => new Promise(() => undefined)),
  getPagePreviewUrl: jest.fn(() => new Promise(() => undefined)),
}));

// gridgo-client#480 (CEB14BA0): one press per file (see AGENTS.md, Running and testing).

it("puts a tapped page on the colour list and redraws the counts at once", async () => {
  seedPreview({ print: { colourMode: "choose", colourPages: "8" } });
  await renderScreen(<PreviewStep />);
  expect(screen.getByLabelText("11 B&W")).toBeTruthy();
  await fireEvent.press(screen.getByRole("radio", { name: "Page 12 in colour" }));
  expect(useExpress.getState().prints[0].colourPages).toBe("8, 12");
  expect(await screen.findByLabelText("10 B&W")).toBeTruthy();
  expect(screen.getByLabelText("1 Light colour")).toBeTruthy();
  expect(screen.getByLabelText("Colour pages: 8, 12. Edit page numbers")).toBeTruthy();
});
