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

// Review finding: a changed price is re-quoted and shown; the client still sends it themselves.
it("re-quotes a changed price, waits, and sends the new total under a fresh key", async () => {
  jest
    .mocked(api.prepareExpressPreview)
    .mockResolvedValue([{ fileId: REPORT_FILE.fileId, analysisKey: "prepared", status: "ready" }]);
  jest
    .mocked(api.quoteExpressReplacement)
    .mockResolvedValueOnce(paidQuote)
    .mockResolvedValueOnce({ ...paidQuote, quotedTotalMinor: 1300 });
  const response = { orderId: "order_1", state: "payment_authorized", expressOrder: replacementOrder().expressOrder! };
  jest
    .mocked(api.sendExpressReplacement)
    .mockRejectedValueOnce(new api.ApiError(409, { error: "express_file_replacement_quote_changed" }))
    .mockResolvedValueOnce(response);
  const onResult = jest.fn();
  await renderScreen(
    <ReplacementEditor order={replacementOrder()} onResult={onResult} refresh={jest.fn()} onDisabled={jest.fn()} />,
  );
  await fireEvent.press(screen.getByRole("button", { name: "Choose new file" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Preview file and price" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Send replacement to shop" }));
  expect(await screen.findByText("Price updated")).toBeTruthy();
  expect(screen.getByText(/This file would cost ₱13\.00/)).toBeTruthy();
  expect(onResult).not.toHaveBeenCalled();
  expect(api.sendExpressReplacement).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole("button", { name: "Send replacement to shop" }));
  await screen.findByText("Price updated");
  expect(api.sendExpressReplacement).toHaveBeenCalledTimes(2);
  const [first, second] = jest.mocked(api.sendExpressReplacement).mock.calls;
  expect(second[2]).not.toBe(first[2]);
  expect(second[1]).toEqual(expect.objectContaining({ expectedTotalMinor: 1300 }));
  expect(onResult).toHaveBeenCalledWith(response);
});
