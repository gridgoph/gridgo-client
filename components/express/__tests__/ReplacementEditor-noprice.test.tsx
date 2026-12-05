import { fireEvent, screen } from "@testing-library/react-native";

import { ReplacementEditor } from "@/components/express/ReplacementEditor";
import * as api from "@/lib/api";
import { replacementOrder } from "@/test/replacementEditorSetup";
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

// Review finding 3/4: a paid no-price decision cancels the order now and uses a change.
it("says a paid no-price decision cancels this order and uses a change", async () => {
  jest
    .mocked(api.prepareExpressPreview)
    .mockResolvedValue([{ fileId: REPORT_FILE.fileId, analysisKey: "prepared", status: "ready" }]);
  jest
    .mocked(api.quoteExpressReplacement)
    .mockResolvedValue({ mode: "paid_reaccept", quoteStatus: "no_shop_price", oldUnitCount: 4, newUnitCount: 9, canSend: false });
  await renderScreen(
    <ReplacementEditor order={replacementOrder()} onResult={jest.fn()} refresh={jest.fn()} onDisabled={jest.fn()} />,
  );
  await fireEvent.press(screen.getByRole("button", { name: "Choose new file" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Preview file and price" }));
  expect(await screen.findByRole("button", { name: "Cancel order and get a refund" })).toBeTruthy();
  expect(screen.getByText(/Continuing cancels this order now and starts a full refund\. You choose another printer once the refund is settled\./)).toBeTruthy();
  expect(screen.getByText("Confirming uses 1 of your 2 changes left.")).toBeTruthy();
});
