import "react-native-gesture-handler/jestSetup";
import { fireEvent, screen } from "@testing-library/react-native";

import { FileViewer } from "@/components/express/FileViewer";
import * as api from "@/lib/api";
import { defaultPrintV2 } from "@/lib/express";
import { renderScreen } from "@/test/renderScreen";
import { REPORT_FILE } from "@/test/expressPreviewFixtures";
import { preparedWithPages, signedPage } from "@/test/viewerPages";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getPagePreviewUrl: jest.fn(),
  retryPagePreview: jest.fn(),
  getFile: jest.fn(() => new Promise(() => undefined)),
}));

// gridgo-api#484: Retry renders the page again through its own retry route.
it("retries a failed page through the page's retry route and draws it", async () => {
  jest.mocked(api.getPagePreviewUrl).mockRejectedValue(new api.ApiError(503, { error: "preview_render_timeout" }));
  jest.mocked(api.retryPagePreview).mockResolvedValue(signedPage(3));
  const print = defaultPrintV2(REPORT_FILE);
  await renderScreen(<FileViewer open onClose={jest.fn()} file={REPORT_FILE} print={print} views={null} prepared={preparedWithPages()} startIndex={2} />);
  expect(await screen.findByText("Drawing page 3 took too long. Retry.")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Retry page 3" }));
  expect(await screen.findByTestId("viewer-page-image")).toBeTruthy();
  expect(api.retryPagePreview).toHaveBeenCalledWith("/files/file_output/preview?page=3");
});
