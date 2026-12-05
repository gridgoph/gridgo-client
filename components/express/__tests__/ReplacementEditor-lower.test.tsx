import { fireEvent, screen } from "@testing-library/react-native";

import { ReplacementEditor } from "@/components/express/ReplacementEditor";
import * as api from "@/lib/api";
import { paidQuote, replacementOrder } from "@/test/replacementEditorSetup";
import { REPORT_FILE } from "@/test/expressPreviewFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("@/lib/nativeModules", () => ({
  ...jest.requireActual("@/lib/nativeModules"),
  getDocumentPickerNative: () => ({
    getDocumentAsync: async () => ({ assets: [{ uri: "file:///report.pdf", name: "report.pdf" }] }),
  }),
}));
jest.mock("@/lib/upload/send", () => ({
  ...jest.requireActual("@/lib/upload/send"),
  startUpload: () => ({
    done: Promise.resolve(jest.requireActual("@/test/expressPreviewFixtures").REPORT_FILE),
    cancel: jest.fn(),
  }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressPreview: jest.fn(),
  quoteExpressReplacement: jest.fn(),
  sendExpressReplacement: jest.fn(),
}));

// Review finding: the lower quote was helper-tested only. Rendered, it must lead with what was paid.
it("leads a lower quote with what was paid, says the difference stays, and names the one-minute consequence", async () => {
  jest
    .mocked(api.prepareExpressPreview)
    .mockResolvedValue([{ fileId: REPORT_FILE.fileId, analysisKey: "prepared", status: "ready" }]);
  jest.mocked(api.quoteExpressReplacement).mockResolvedValue(paidQuote);
  await renderScreen(
    <ReplacementEditor order={replacementOrder()} onResult={jest.fn()} refresh={jest.fn()} onDisabled={jest.fn()} />,
  );
  await fireEvent.press(screen.getByRole("button", { name: "Choose new file" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Preview file and price" }));
  expect(await screen.findByText("Nothing more to pay")).toBeTruthy();
  expect(screen.getByText("You paid ₱17.00. This file would cost ₱11.00, but the difference is not returned.")).toBeTruthy();
  expect(screen.getByText(/has 1 minute to accept\. If it refuses or doesn't answer, this order is cancelled and refunded in full/)).toBeTruthy();
  expect(screen.queryByText(/New price/)).toBeNull();
  expect(screen.getByRole("button", { name: "Send replacement to shop" })).toBeTruthy();
});
