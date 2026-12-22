import { fireEvent, screen } from "@testing-library/react-native";

import { PreviewFooter, PreviewStep } from "@/components/express/PreviewStep";
import { renderScreen } from "@/test/renderScreen";
import { defaultPrintV2 } from "@/lib/express";
import { useExpress } from "@/store/express";
import { QUOTE_FILE, REPORT_FILE, seedPreview } from "@/test/expressPreviewFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressPreview: jest.fn(async () => []),
  readExpressPrinters: jest.fn(async () => ({ shops: [], sort: "nearby", expanded: false, expandedZones: [], expansionReason: null, fareBands: [] })),
  getFile: jest.fn(() => new Promise(() => undefined)),
  getPagePreviewUrl: jest.fn(() => new Promise(() => undefined)),
}));


it.each([1, 2] as const)("jumps to an outstanding warning in a different file without approving it (v%i)", async (printVersion) => {
  const report = seedPreview();
  useExpress.setState({
    printVersion,
    files: [REPORT_FILE, QUOTE_FILE],
    prints: [report, defaultPrintV2(QUOTE_FILE)],
    activeFileId: REPORT_FILE.fileId,
  });
  const onContinue = jest.fn();
  const onReview = jest.fn();
  await renderScreen(
    <>
      <PreviewStep />
      <PreviewFooter onContinue={onContinue} onReview={onReview} />
    </>,
  );
  expect(screen.getByText("File 1 of 2")).toBeTruthy();
  expect(screen.getByText("Fix or keep the warning first")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Review file 2" }));
  expect(useExpress.getState().activeFileId).toBe(QUOTE_FILE.fileId);
  expect(screen.getByText("File 2 of 2")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Keep: File is Legal, printing on A4" })).toBeTruthy();
  expect(screen.getByText("File is Legal, printing on A4").props.numberOfLines).toBeUndefined();
  expect(screen.queryByText("Fix or keep the warning first")).toBeNull();
  expect(screen.getByText("Fix or keep the warning, then tick Looks right.")).toBeTruthy();
  expect(onReview).toHaveBeenCalledTimes(1);
  expect(onContinue).not.toHaveBeenCalled();
  expect(useExpress.getState().tickedKey).toBeNull();
});
