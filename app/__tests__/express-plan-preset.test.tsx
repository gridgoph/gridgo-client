import { screen } from "@testing-library/react-native";

import { FilesStep } from "@/components/express/FilesStep";
import { PreviewStep } from "@/components/express/PreviewStep";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { PLAN_FILE, PLACE } from "@/test/expressPreviewFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressPreview: jest.fn(async () => []),
  readExpressPrinters: jest.fn(async () => ({ shops: [], sort: "nearby", expanded: false, expandedZones: [], expansionReason: null, fareBands: [] })),
  getFile: jest.fn(() => new Promise(() => undefined)),
}));

// gridgo-client#505 (35BF569B): a plan card opens Express on Plans of its type. No presses here.

beforeEach(() => useExpress.getState().reset());

it("asks for plans on Your files, saying which plan they print as", async () => {
  useExpress.getState().presetPlan("blue_ink");
  await renderScreen(<FilesStep />);
  expect(screen.getByText("Add your plans")).toBeTruthy();
  expect(screen.getByText("Prints in blue ink on white paper. PDF or photos; we read the size from your file.")).toBeTruthy();
  expect(screen.queryByText("Add your documents")).toBeNull();
});

it("opens Preview on Plans with the card's type chosen and the file's own size, with nothing to undo", async () => {
  useExpress.getState().presetPlan("blue_paper");
  useExpress.getState().addFile(PLAN_FILE);
  useExpress.setState({ place: PLACE, whoPrints: "on" });
  useExpress.getState().goTo("preview");
  await renderScreen(<PreviewStep />);

  expect(useExpress.getState().previewView).toBe("settings");
  expect(screen.getByRole("radio", { name: /^Blue paper/ }).props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.getByRole("radio", { name: /^Whiteprint/ }).props.accessibilityState).toMatchObject({ selected: false });
  expect(useExpress.getState().prints[0]).toMatchObject({ product: "plans", planType: "blue_paper", planSize: "24x36" });
  expect(screen.queryByText("Plan-size file, so we switched to Plans")).toBeNull();
});
