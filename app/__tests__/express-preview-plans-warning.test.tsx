import { fireEvent, screen } from "@testing-library/react-native";

import type { StoredFile } from "@/lib/api";
import { PreviewFooter, PreviewStep } from "@/components/express/PreviewStep";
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

// gridgo-client#516 (issue report 3BE4D3B1): the Plans card says the file's own
// size and carries the Documents size warning. One press, in the last test.

const step = (
  <>
    <PreviewStep />
    <PreviewFooter onContinue={jest.fn()} />
  </>
);

function planFile(fileId: string, detected: Partial<NonNullable<StoredFile["detected"]>>): StoredFile {
  return {
    fileId,
    originalFilename: "Sample-Plan.pdf",
    state: "ready",
    detectedContentType: "application/pdf",
    detected: { pageCount: 1, pageSize: null, ...detected },
  } as unknown as StoredFile;
}

const A5_FILE = planFile("file_a5", { pageSize: "A5", widthMilli: 148_000, heightMilli: 210_000 });
const A1_FILE = planFile("file_a1", { widthMilli: 594_000, heightMilli: 841_000 });
const PAGE = [{ page: 1, strongColourBps: 0 }];

it("warns about an A5 file on 30×40 in with Keep only, and holds Looks right", async () => {
  seedPreview({ file: A5_FILE, print: { product: "plans", planSize: "30x40" }, pages: PAGE });
  await renderScreen(step);
  expect(screen.getByText("1 page · A5")).toBeTruthy();
  expect(screen.getByText("File is A5, printing on 30×40 in")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Keep: File is A5, printing on 30×40 in" })).toBeTruthy();
  expect(screen.queryByText(/^Use /)).toBeNull();
  expect(screen.getByText("Fix or keep the warning first")).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: "Looks right" }).props.accessibilityState).toMatchObject({ disabled: true });
});

it("shows the warning, not the switch note, once a switched plan is set to another size", async () => {
  seedPreview({ file: A1_FILE, print: { planSize: "30x40" }, pages: PAGE });
  await renderScreen(step);
  expect(useExpress.getState().prints[0]).toMatchObject({ product: "plans", switchedToPlans: true });
  expect(screen.getByText("1 page · A1")).toBeTruthy();
  expect(screen.getByText("File is A1, printing on 30×40 in")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Use A1" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Keep: File is A1, printing on 30×40 in" })).toBeTruthy();
  expect(screen.queryByText("Plan-size file, so we switched to Plans")).toBeNull();
  expect(screen.getByRole("checkbox", { name: "Looks right" }).props.accessibilityState).toMatchObject({ disabled: true });
});

it("switches an A1 file on 30×40 in to A1 from the warning and frees Looks right", async () => {
  seedPreview({ file: A1_FILE, print: { planSize: "30x40", switchedToPlans: false }, pages: PAGE });
  await renderScreen(step);
  fireEvent.press(screen.getByRole("button", { name: "Use A1" }));
  expect(useExpress.getState().prints[0].planSize).toBe("a1");
  expect(await screen.findByRole("checkbox", { name: "Looks right" })).toBeTruthy();
  expect(screen.queryByText("File is A1, printing on 30×40 in")).toBeNull();
  expect(screen.getByRole("checkbox", { name: "Looks right" }).props.accessibilityState).toMatchObject({ disabled: false });
});
