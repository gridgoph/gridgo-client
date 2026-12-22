import { act, screen } from "@testing-library/react-native";

import { SafeAreaProvider } from "react-native-safe-area-context";
import * as api from "@/lib/api";
import { PreviewFooter, PreviewStep } from "@/components/express/PreviewStep";
import { renderScreen } from "@/test/renderScreen";
import { fromKey, useExpress } from "@/store/express";
import { PLACE, PLAN_FILE, QUOTE_FILE, seedPreview } from "@/test/expressPreviewFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressPreview: jest.fn(async () => []),
  readExpressPrinters: jest.fn(async () => ({ shops: [], sort: "nearby", expanded: false, expandedZones: [], expansionReason: null, fareBands: [] })),
  getFile: jest.fn(() => new Promise(() => undefined)),
  getPagePreviewUrl: jest.fn(() => new Promise(() => undefined)),
}));

// gridgo-client#480 (CEB14BA0): the one-screen Express Preview. No presses in this file.

const step = (
  <>
    <PreviewStep />
    <PreviewFooter onContinue={jest.fn()} />
  </>
);

it("shows a longer document in the same layout as one-page files, with inline page colour, cheaper B&W price and total near you", async () => {
  seedPreview({
    prices: [
      { prints: {}, minor: 5400 },
      { prints: { colourMode: "all_bw" }, minor: 4350 },
    ],
  });
  await renderScreen(step);
  expect(screen.getByText("12 pages · A4")).toBeTruthy();
  for (const label of ["Documents", "Plans", "A4, 210×297 mm", "Auto", "All B&W", "Choose", "One", "Two", "Portrait", "Landscape", "Fit to page", "Centred", "Top-left"]) {
    expect(screen.getAllByLabelText(label).length).toBeGreaterThan(0);
  }
  expect(screen.getByText("5 · Light")).toBeTruthy();
  expect(screen.getByText("8 · Full")).toBeTruthy();
  expect(screen.getByText("Colour by page")).toBeTruthy();
  expect(screen.getByLabelText("9 B&W")).toBeTruthy();
  expect(screen.getByLabelText("2 Light colour, up to 25%")).toBeTruthy();
  expect(screen.getByLabelText("1 Full colour, over 25%")).toBeTruthy();
  expect(screen.getByText("All B&W from ₱43.50 nearby")).toBeTruthy();
  expect(screen.getByLabelText("Pages: All 12. Change pages")).toBeTruthy();
  expect(screen.getByText("1 copy")).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: "Looks right" })).toBeTruthy();
  expect(screen.getByText("12 pages")).toBeTruthy();
  expect(screen.getByText("From ₱54 nearby")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Choose who prints it" })).toBeTruthy();
});

it("in Choose, marks the page the client changed and prices the new mix against Auto", async () => {
  seedPreview({
    print: { colourMode: "choose", colourPages: "8, 12" },
    prices: [
      { prints: {}, minor: 5200 },
      { prints: { colourMode: "auto", colourPages: "" }, minor: 5400 },
    ],
  });
  await renderScreen(step);
  expect(screen.getByText("Set each page to colour (CLR) or B&W.")).toBeTruthy();
  expect(screen.getByText("5 · you set")).toBeTruthy();
  expect(screen.getByLabelText("Colour pages: 8, 12. Edit page numbers")).toBeTruthy();
  expect(screen.getByLabelText("10 B&W")).toBeTruthy();
  expect(screen.getByLabelText("1 Light colour")).toBeTruthy();
  expect(screen.getByLabelText("1 Full colour")).toBeTruthy();
  expect(screen.getByRole("radio", { name: "Page 8 in colour" }).props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.getByRole("radio", { name: "Page 5 in black and white" }).props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.getByText("From ₱52 · was ₱54")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Choose who prints it" })).toBeTruthy();
});

it("says what is still being measured instead of guessing", async () => {
  seedPreview({ pages: null });
  await renderScreen(step);
  expect(screen.getByText("Checking colour on 12 pages…")).toBeTruthy();
  expect(screen.queryByText(/· B&W$/)).toBeNull();
  // UX review C-02: no "checked" card with zero counts while the check runs.
  expect(screen.queryByText("Colour by page")).toBeNull();
  expect(screen.queryByLabelText("0 B&W")).toBeNull();
});

// UX review C-03: the B&W line never keeps a "…" — it waits for a price or says none.
it("leaves the cheaper B&W line without a price until a price exists", async () => {
  seedPreview({ prices: [{ prints: {}, minor: 5400 }] });
  await renderScreen(step);
  expect(screen.queryByText(/All B&W from/)).toBeNull();
  expect(screen.queryByText(/…/)).toBeNull();
});

it("shows Finding prices… in the footer while near-you prices are loading (S2)", async () => {
  const print = seedPreview({ print: { colourMode: "choose", colourPages: "8" } });
  const key = fromKey([print], { place: PLACE, fulfilment: "pickup" });
  useExpress.setState({ fromPrices: { [key]: { status: "loading" } } });
  await renderScreen(step);
  expect(screen.getByText("Finding prices…")).toBeTruthy();
  expect(screen.queryByText("Priced next")).toBeNull();
});

it("draws a one-page file's settings with its paper warning, and holds Looks right until it is settled", async () => {
  seedPreview({ file: QUOTE_FILE, pages: [{ page: 1, strongColourBps: 0, measuredTier: "bw" }] });
  await renderScreen(step);
  expect(screen.getByText("1 page · Legal")).toBeTruthy();
  expect(screen.getByText("File is Legal, printing on A4")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Keep: File is Legal, printing on A4" })).toBeTruthy();
  for (const label of ["Documents", "Plans", "A4, 210×297 mm", "Auto", "All B&W", "Choose", "One", "Two", "Portrait", "Landscape", "Fit to page", "Centred", "Top-left"]) {
    expect(screen.getAllByLabelText(label).length).toBeGreaterThan(0);
  }
  expect(
    screen.getByText("Auto: GRIDGO reads the colour on every page and prices each one. This page: B&W. Orientation Auto follows the file."),
  ).toBeTruthy();
  expect(screen.getByLabelText("Pages: All 1. Change pages")).toBeTruthy();
  expect(screen.getByText("1 copy")).toBeTruthy();
  expect(screen.getByText("Fix or keep the warning first")).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: "Looks right" }).props.accessibilityState).toMatchObject({ disabled: true });
  // The button stays operable and says what holds it (1210N review).
  expect(screen.getByRole("button", { name: "Choose who prints it" }).props.accessibilityHint).toBe("Fix or keep the warning, then tick Looks right.");
});

it("opens a plan-sized drawing as Plans, with the blue types' ink locked and one side only", async () => {
  seedPreview({
    file: PLAN_FILE,
    print: { planType: "blue_paper" },
    pages: [{ page: 1, strongColourBps: 0 }],
    prices: [
      { prints: { planType: "whiteprint" }, minor: 4050 },
      { prints: { planType: "blue_ink" }, minor: 3375 },
      { prints: { planType: "blue_paper" }, minor: 4050 },
    ],
  });
  await renderScreen(step);
  expect(screen.getByText(/^1 page · 24 × 36 in · portrait$/)).toBeTruthy();
  expect(screen.getByText("Plan-size file, so we switched to Plans")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Undo: Plan-size file, so we switched to Plans" })).toBeTruthy();
  expect(screen.getByLabelText("Whiteprint, from ₱40.50")).toBeTruthy();
  expect(screen.getByLabelText("Blue ink, from ₱33.75")).toBeTruthy();
  expect(screen.getByLabelText("Blue paper, from ₱40.50")).toBeTruthy();
  expect(screen.getByText("Each shop prices sizes")).toBeTruthy();
  expect(screen.getByLabelText("Blue ink only, fixed")).toBeTruthy();
  expect(screen.getByLabelText("Two, not available").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByText("Plans always print on one side. Every colour in your file prints as blue.")).toBeTruthy();
  // gridgo-client#512: the same orientation choice as Documents, Auto by default.
  expect(screen.getByText("ORIENTATION")).toBeTruthy();
  expect(screen.getByRole("radio", { name: "Auto" }).props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.getByRole("radio", { name: "Portrait" }).props.accessibilityState).toMatchObject({ disabled: false });
  expect(screen.getByRole("radio", { name: "Landscape" }).props.accessibilityState).toMatchObject({ disabled: false });
  expect(screen.getByText("Each shop prices it")).toBeTruthy();
  // Never the word for a printed page that the public copy avoids.
  expect(screen.queryByText(/sheet/i)).toBeNull();
});

it("draws a landscape plan on its side under Auto, and locks Portrait and Landscape on a GRIDGO that cannot turn plans yet", async () => {
  // gridgo-client#512 (B9A9911F): a one-page 20 × 30 in plan, drawn landscape.
  seedPreview({
    file: { ...PLAN_FILE, detected: { pageCount: 1, pageSize: null, widthMilli: 762000, heightMilli: 508000 } } as typeof PLAN_FILE,
    pages: [{ page: 1, strongColourBps: 0 }],
  });
  useExpress.setState({ planOrientation: false });
  await renderScreen(step);
  // UX review C-11: the size the way the file reads, in the unit the Files step used.
  expect(screen.getByText("1 page · 30 × 20 in · landscape")).toBeTruthy();
  const sheet = screen.getByLabelText("One-sided black and white print preview");
  const { width, height } = sheet.props.style as { width: number; height: number };
  expect(width).toBeGreaterThan(height);
  expect(screen.getByRole("radio", { name: "Auto" }).props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.getByLabelText("Portrait, not available").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByLabelText("Landscape, not available").props.accessibilityState).toMatchObject({ disabled: true });
});

it("cancels comparison quotes and preview polls when another route covers Preview", async () => {
  jest.useFakeTimers();
  try {
    const print = seedPreview();
    const prepare = jest.mocked(api.prepareExpressPreview).mockClear().mockResolvedValue([{
      fileId: print.fileId, status: "pending", analysisKey: "b".repeat(64),
    }]);
    let quote!: (value: api.ExpressPrintersRead) => void;
    const read = jest.mocked(api.readExpressPrinters).mockClear()
      .mockImplementationOnce(() => new Promise((resolve) => { quote = resolve; }));
    const view = await renderScreen(<PreviewStep focused />);
    await act(async () => jest.advanceTimersByTimeAsync(600));
    expect(read).toHaveBeenCalledTimes(1);
    expect(prepare).toHaveBeenCalledTimes(1);
    await view.rerender(<SafeAreaProvider><PreviewStep focused={false} /></SafeAreaProvider>);
    expect(read.mock.calls[0][1]?.aborted).toBe(true);
    expect(prepare.mock.calls[0][1]?.aborted).toBe(true);
    const hidden = useExpress.getState();
    await act(async () => {
      quote({ shops: [], sort: "nearby", expanded: false, expandedZones: [], expansionReason: null, fareBands: [] });
      await jest.advanceTimersByTimeAsync(60_000);
    });
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledTimes(1);
    expect(useExpress.getState()).toBe(hidden);
    await view.unmount();
  } finally {
    jest.useRealTimers();
  }
});

it("shows the selected B&W output without a second colour switch or original colour counts", async () => {
  seedPreview({ print: { colourMode: "all_bw" } });
  await renderScreen(step);
  expect(screen.getByText("12 pages in black and white")).toBeTruthy();
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.queryByLabelText("1 Full colour, over 25%")).toBeNull();
});
