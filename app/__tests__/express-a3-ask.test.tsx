import { act, screen } from "@testing-library/react-native";

import ExpressScreen from "@/app/express/index";
import { PreviewFooter, PreviewStep } from "@/components/express/PreviewStep";
import type { StoredFile } from "@/lib/api";
import { a3PaperVariants } from "@/lib/expressA3";
import { defaultPrintV2 } from "@/lib/express";
import { geometryKey, specKey } from "@/lib/expressPreview";
import { fromKey, useExpress, type FromPrice } from "@/store/express";
import { PLACE, PLAN_FILE, REPORT_FILE } from "@/test/expressPreviewFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    Stack: { Screen: () => null },
    useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
    useLocalSearchParams: () => ({}),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));
jest.mock("@/hooks/useExpressDefaultPlace", () => ({ useExpressDefaultPlace: jest.fn() }));
jest.mock("@/hooks/useExpressPrinterRead", () => ({ useExpressPrinterRead: jest.fn() }));
jest.mock("@/hooks/usePrinterLocations", () => ({ usePrinterLocations: () => null }));
jest.mock("@/hooks/useScreenFocused", () => ({ useScreenFocused: () => true }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressPreview: jest.fn(async () => []),
  readExpressPrinters: jest.fn(async () => ({ shops: [], sort: "nearby", expanded: false, expandedZones: [], expansionReason: null, fareBands: [] })),
  getFile: jest.fn(() => new Promise(() => undefined)),
  getPagePreviewUrl: jest.fn(() => new Promise(() => undefined)),
  getSettings: jest.fn(async () => ({ deliveryFeeBands: [] })),
}));

// gridgo-client#601: Express Documents A3 paper ask. No presses in this file.

const A3_FILE = {
  fileId: "file_a3",
  originalFilename: "Poster-Deck.pdf",
  state: "ready",
  detectedContentType: "application/pdf",
  size: 520_000,
  detected: { pageCount: 10, pageSize: "A3", widthMilli: 297_000, heightMilli: 420_000 },
} as StoredFile;

const MIXED_FILE = {
  fileId: "file_mixed",
  originalFilename: "Thesis-With-Charts.pdf",
  state: "ready",
  detectedContentType: "application/pdf",
  size: 640_000,
  detected: {
    pageCount: 10,
    pageSize: "A4",
    widthMilli: 210_000,
    heightMilli: 297_000,
    pageEnvelope: { shortSideMilli: 297_000, longSideMilli: 420_000, mixed: true },
  },
} as StoredFile;

function seedFilesStep(file: StoredFile, prices?: { a3?: FromPrice; a4?: FromPrice }) {
  useExpress.getState().reset();
  useExpress.getState().addFile(file);
  const print = useExpress.getState().prints[0];
  const where = { place: PLACE, fulfilment: "pickup" as const };
  const variants = a3PaperVariants([print], file.fileId);
  const fromPrices: Record<string, FromPrice> = {};
  if (prices?.a3) fromPrices[fromKey(variants.a3, where)] = prices.a3;
  if (prices?.a4) fromPrices[fromKey(variants.a4, where)] = prices.a4;
  const pages = Array.from({ length: file.detected?.pageCount ?? 1 }, (_, i) => ({
    page: i + 1,
    strongColourBps: 0,
    measuredTier: "bw" as const,
  }));
  useExpress.setState({
    step: "files",
    whoPrints: "on",
    place: PLACE,
    fulfilment: "pickup",
    previews: { [specKey(print)]: { fileId: file.fileId, analysisKey: "a".repeat(64), status: "ready", pages } },
    measures: { [geometryKey(print)]: pages },
    fromPrices,
  });
}

it("asks straight away on an A3 file with neither button preselected, prices on both, and holds Continue", async () => {
  seedFilesStep(A3_FILE, {
    a3: { status: "ready", minor: 12000 },
    a4: { status: "ready", minor: 4500 },
  });
  await renderScreen(<ExpressScreen />);

  expect(screen.getByText("This file is A3. How should it print?")).toBeTruthy();
  const a3Btn = screen.getByRole("button", { name: "Print on A3, From ₱120" });
  const a4Btn = screen.getByRole("button", { name: "Shrink to fit A4, From ₱45" });
  expect(a3Btn.props.accessibilityState).toMatchObject({ selected: false });
  expect(a4Btn.props.accessibilityState).toMatchObject({ selected: false });
  expect(screen.getByRole("button", { name: "Continue" }).props.accessibilityState).toMatchObject({ disabled: true });
});

it("leaves an A4 file completely unchanged with Continue ready immediately", async () => {
  seedFilesStep(REPORT_FILE);
  await renderScreen(<ExpressScreen />);

  expect(screen.queryByText(/How should it print/)).toBeNull();
  expect(screen.queryByText("Print on A3")).toBeNull();
  expect(screen.queryByText("Shrink to fit A4")).toBeNull();
  expect(screen.getByRole("button", { name: "Continue" }).props.accessibilityState).toMatchObject({ disabled: false });
});

it("asks the same question for a mixed PDF with some A3 pages and holds Continue", async () => {
  seedFilesStep(MIXED_FILE, {
    a3: { status: "ready", minor: 15000 },
    a4: { status: "ready", minor: 5000 },
  });
  await renderScreen(<ExpressScreen />);

  expect(screen.getByText("Some pages are A3. How should it print?")).toBeTruthy();
  const a3Btn = screen.getByRole("button", { name: "Print on A3, From ₱150" });
  const a4Btn = screen.getByRole("button", { name: "Shrink to fit A4, From ₱50" });
  expect(a3Btn.props.accessibilityState).toMatchObject({ selected: false });
  expect(a4Btn.props.accessibilityState).toMatchObject({ selected: false });
  expect(screen.getByRole("button", { name: "Continue" }).props.accessibilityState).toMatchObject({ disabled: true });
});

it("says 'Shop prices it' on the A3 button when no nearby shop lists an A3 price", async () => {
  seedFilesStep(A3_FILE, {
    a3: { status: "ready", minor: null },
    a4: { status: "ready", minor: 4500 },
  });
  await renderScreen(<ExpressScreen />);

  expect(screen.getByRole("button", { name: "Print on A3, Shop prices it" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Shrink to fit A4, From ₱45" })).toBeTruthy();
});

it("leaves Plans unchanged", async () => {
  seedFilesStep(PLAN_FILE);
  await renderScreen(<ExpressScreen />);

  expect(screen.queryByText(/How should it print/)).toBeNull();
  expect(screen.queryByText("Print on A3")).toBeNull();
  expect(screen.getByRole("button", { name: "Continue" }).props.accessibilityState).toMatchObject({ disabled: false });
});

it("if an unchosen A3 document reaches Preview, shows the A3 ask instead of the old warning and leaves paper unselected", async () => {
  useExpress.getState().reset();
  const print = defaultPrintV2(A3_FILE);
  const where = { place: PLACE, fulfilment: "pickup" as const };
  const variants = a3PaperVariants([print], A3_FILE.fileId);
  const pages = Array.from({ length: 10 }, (_, i) => ({ page: i + 1, strongColourBps: 0, measuredTier: "bw" as const }));
  useExpress.setState({
    step: "preview",
    previewView: "settings",
    whoPrints: "on",
    files: [A3_FILE],
    prints: [print],
    activeFileId: A3_FILE.fileId,
    place: PLACE,
    fulfilment: "pickup",
    previews: { [specKey(print)]: { fileId: A3_FILE.fileId, analysisKey: "a".repeat(64), status: "ready", pages } },
    measures: { [geometryKey(print)]: pages },
    fromPrices: {
      [fromKey(variants.a3, where)]: { status: "ready", minor: 12000 },
      [fromKey(variants.a4, where)]: { status: "ready", minor: 4500 },
    },
  });
  await renderScreen(
    <>
      <PreviewStep />
      <PreviewFooter onContinue={jest.fn()} />
    </>,
  );

  expect(screen.getByText("This file is A3. How should it print?")).toBeTruthy();
  expect(screen.queryByText(/^10 pages ·/)).toBeNull();
  expect(screen.queryByText("File is A3, printing on A4")).toBeNull();
  expect(screen.getByRole("radio", { name: "A4, 210×297 mm" }).props.accessibilityState).toMatchObject({ selected: false });
  expect(screen.getByRole("radio", { name: "A3, 297×420 mm" }).props.accessibilityState).toMatchObject({ selected: false });
  expect(screen.getByText("Choose A3 or A4 first")).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: "Looks right" }).props.accessibilityState).toMatchObject({ disabled: true });
});

it("renders the A3 question exactly once above the inline page strip on a multi-page file", async () => {
  useExpress.getState().reset();
  const print = defaultPrintV2(A3_FILE);
  const where = { place: PLACE, fulfilment: "pickup" as const };
  const variants = a3PaperVariants([print], A3_FILE.fileId);
  const pages = Array.from({ length: 10 }, (_, i) => ({ page: i + 1, strongColourBps: 0, measuredTier: "bw" as const }));
  useExpress.setState({
    step: "preview",
    previewView: "pages",
    whoPrints: "on",
    files: [A3_FILE],
    prints: [print],
    activeFileId: A3_FILE.fileId,
    place: PLACE,
    fulfilment: "pickup",
    previews: { [specKey(print)]: { fileId: A3_FILE.fileId, analysisKey: "a".repeat(64), status: "ready", pages } },
    measures: { [geometryKey(print)]: pages },
    fromPrices: {
      [fromKey(variants.a3, where)]: { status: "ready", minor: 12000 },
      [fromKey(variants.a4, where)]: { status: "ready", minor: 4500 },
    },
  });
  await renderScreen(<PreviewStep />);

  expect(screen.getAllByText("This file is A3. How should it print?")).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: "Print on A3, From ₱120" })).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: "Shrink to fit A4, From ₱45" })).toHaveLength(1);
  expect(screen.getByText("GRIDGO checked the colour on every page")).toBeTruthy();
});

it("shows honest no-price wording instead of 'Checking price…' against an older server without per-page preview", async () => {
  seedFilesStep(A3_FILE);
  useExpress.setState({ printVersion: 1 });
  await renderScreen(<ExpressScreen />);

  expect(screen.getByRole("button", { name: "Print on A3, Shop prices it" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Shrink to fit A4, Priced next" })).toBeTruthy();
  expect(screen.queryByText("Checking price…")).toBeNull();
});

it("keeps the classic Preview summary in sync when the paper changes after the A3 choice", async () => {
  seedFilesStep(A3_FILE);
  useExpress.getState().chooseA3Paper(A3_FILE.fileId, "a3");
  useExpress.setState({ step: "preview", printVersion: 1 });
  await renderScreen(<PreviewStep />);
  expect(screen.getByText("10 pages · Prints on A3")).toBeTruthy();

  await act(async () => useExpress.getState().changePrint(A3_FILE.fileId, { paper: "a4" }));
  expect(screen.getByText("10 pages · Prints on A4")).toBeTruthy();
  expect(screen.queryByText("10 pages · Prints on A3")).toBeNull();
});

it("keeps the source size on a classic Preview without the A3 choice", async () => {
  seedFilesStep(A3_FILE);
  useExpress.setState({ step: "preview", printVersion: 1, whoPrints: "off" });
  await renderScreen(<PreviewStep />);
  expect(screen.getByText("10 pages · A3")).toBeTruthy();
  expect(screen.queryByText(/How should it print/)).toBeNull();
});
