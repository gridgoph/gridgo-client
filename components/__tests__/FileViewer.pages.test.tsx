import "react-native-gesture-handler/jestSetup";
import { fireEvent, screen } from "@testing-library/react-native";

import { FileViewer } from "@/components/express/FileViewer";
import * as api from "@/lib/api";
import { defaultPrintV2 } from "@/lib/express";
import { renderScreen } from "@/test/renderScreen";
import { REPORT_FILE, REPORT_PAGES } from "@/test/expressPreviewFixtures";
import { imageSource } from "@/test/imageSource";
import { preparedWithPages, signedPage } from "@/test/viewerPages";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getPagePreviewUrl: jest.fn(),
  retryPagePreview: jest.fn(),
  getFile: jest.fn(() => new Promise(() => undefined)),
}));

// CEB14BA0 / gridgo-api#484: every page of the viewer is GRIDGO's own picture of the prepared print.

const print = defaultPrintV2(REPORT_FILE);

function pageFromPath(path: string): number {
  return Number(path.split("page=")[1]);
}

function imageUri(): string {
  const image = screen.getByTestId("viewer-page-image");
  const source = image.props.source;
  return Array.isArray(source) ? source[0].uri : source.uri;
}

beforeEach(() => {
  jest.mocked(api.getPagePreviewUrl).mockReset();
  jest.mocked(api.getPagePreviewUrl).mockImplementation(async (path: string) => signedPage(pageFromPath(path)));
});

it("draws page 1 from its own resolver", async () => {
  await renderScreen(<FileViewer open onClose={jest.fn()} file={REPORT_FILE} print={print} views={null} prepared={preparedWithPages()} />);
  expect(await screen.findByTestId("viewer-page-image")).toBeTruthy();
  expect(api.getPagePreviewUrl).toHaveBeenCalledWith("/files/file_output/preview-url?page=1");
  expect(imageUri()).toBe("https://files.example.test/output-page-1.png");
  // Cached under the page's path, not its signed link: reopening the viewer
  // re-signs every page, and that is not a reason to download it again.
  expect(imageSource(screen.getByTestId("viewer-page-image"))?.cacheKey).toBe("page:/files/file_output/preview-url?page=1");
  expect(screen.getByText("Page 1 of 12")).toBeTruthy();
});

it("opens on a later page with that page's real picture, not page one's", async () => {
  await renderScreen(<FileViewer open onClose={jest.fn()} file={REPORT_FILE} print={print} views={null} prepared={preparedWithPages()} startIndex={7} />);
  expect(await screen.findByTestId("viewer-page-image")).toBeTruthy();
  expect(api.getPagePreviewUrl).toHaveBeenCalledWith("/files/file_output/preview-url?page=8");
  expect(imageUri()).toBe("https://files.example.test/output-page-8.png");
  expect(screen.getByText("8 / 12")).toBeTruthy();
});

it("names the source page separately from its position in the print run", async () => {
  const prepared = preparedWithPages([REPORT_PAGES[0], REPORT_PAGES[2]]);
  await renderScreen(
    <FileViewer open onClose={jest.fn()} file={REPORT_FILE} print={{ ...print, pageRange: "1, 3" }} views={null} prepared={prepared} startIndex={1} />,
  );
  await screen.findByTestId("viewer-page-image");
  expect(screen.getByText("File page 3")).toBeTruthy();
  expect(screen.getByText("2 / 2")).toBeTruthy();
  expect(imageUri()).toBe("https://files.example.test/output-page-2.png");
  expect(screen.getByRole("button", { name: "Zoom 100 percent. Zoom in" })).toBeTruthy();
});

it("says the page is being drawn while GRIDGO renders it", async () => {
  jest.mocked(api.getPagePreviewUrl).mockImplementation(() => new Promise(() => undefined));
  await renderScreen(<FileViewer open onClose={jest.fn()} file={REPORT_FILE} print={print} views={null} prepared={preparedWithPages()} />);
  expect(screen.getByText("Drawing page 1 as it prints…")).toBeTruthy();
  expect(screen.queryByTestId("viewer-page-image")).toBeNull();
});

it("says the page is being drawn while the print itself is still being prepared", async () => {
  const pending = { fileId: "file_report", analysisKey: "a".repeat(64), status: "pending" as const };
  await renderScreen(<FileViewer open onClose={jest.fn()} file={REPORT_FILE} print={print} views={null} prepared={pending} />);
  expect(screen.getByText("Drawing page 1 as it prints…")).toBeTruthy();
  expect(api.getPagePreviewUrl).not.toHaveBeenCalled();
});

it("offers Retry when a page could not be drawn", async () => {
  jest.mocked(api.getPagePreviewUrl).mockRejectedValue(new api.ApiError(503, { error: "preview_generation_failed" }));
  await renderScreen(<FileViewer open onClose={jest.fn()} file={REPORT_FILE} print={print} views={null} prepared={preparedWithPages()} />);
  expect(await screen.findByText("GRIDGO could not draw page 1 just now. Retry.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Retry page 1" })).toBeTruthy();
});

// Presses spend the file: last.
it("swipes on to the next page's own picture", async () => {
  await renderScreen(<FileViewer open onClose={jest.fn()} file={REPORT_FILE} print={print} views={null} prepared={preparedWithPages()} />);
  await screen.findByTestId("viewer-page-image");
  fireEvent.press(screen.getByRole("button", { name: "Next page" }));
  expect(await screen.findByText("Page 2 of 12")).toBeTruthy();
  await screen.findByTestId("viewer-page-image");
  expect(api.getPagePreviewUrl).toHaveBeenLastCalledWith("/files/file_output/preview-url?page=2");
  expect(imageUri()).toBe("https://files.example.test/output-page-2.png");
});
