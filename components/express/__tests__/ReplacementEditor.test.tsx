import { fireEvent, screen } from "@testing-library/react-native";

import { ReplacementEditor } from "@/components/express/ReplacementEditor";
import * as api from "@/lib/api";
import { acceptFirstOrder } from "@/test/acceptFirstFixtures";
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

it("quotes the prepared upload for the selected line and sends the exact higher total after review", async () => {
  const order = acceptFirstOrder(
    { productionItems: [{ id: "line-1", itemName: "Document" } as api.ProductionItem] },
    {
      printSettings: [
        {
          fileId: "old",
          copies: 1,
          paper: "a4",
          colour: "bw",
          layout: "fit_to_paper",
          sides: "one",
          acceptedWarnings: [],
          pages: null,
          note: "",
        },
      ],
    },
  );
  jest
    .mocked(api.prepareExpressPreview)
    .mockResolvedValue([{ fileId: REPORT_FILE.fileId, analysisKey: "prepared", status: "ready" }]);
  jest.mocked(api.quoteExpressReplacement).mockResolvedValue({
    mode: "paid_reaccept",
    quoteStatus: "priced",
    oldUnitCount: 2,
    newUnitCount: 12,
    paidTotalMinor: 1100,
    quotedTotalMinor: 4350,
    differenceMinor: 3250,
    requiresPayment: true,
    canSend: true,
  });
  const response = { orderId: order.id, state: order.state, expressOrder: order.expressOrder! };
  jest.mocked(api.sendExpressReplacement).mockResolvedValue(response);
  const onResult = jest.fn();
  await renderScreen(<ReplacementEditor order={order} onResult={onResult} refresh={jest.fn()} onDisabled={jest.fn()} />);
  await fireEvent.press(screen.getByRole("button", { name: "Choose new file" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Preview file and price" }));
  expect(await screen.findByText("Pay ₱32.50 more")).toBeTruthy();
  expect(screen.getByText("You paid ₱11.00. This file costs ₱43.50.")).toBeTruthy();
  // What a refusal costs is said before anything is sent (finding 1).
  expect(screen.getByText(/the shop has 1 minute to accept\. If it refuses or doesn't answer, this order is cancelled and everything you paid is refunded/)).toBeTruthy();
  // The slot is used only once Operations confirms the top-up (review finding 4).
  expect(screen.getByText("Uses 1 of your 2 changes left once Operations confirms your top-up. Cancelling the top-up keeps it.")).toBeTruthy();
  expect(api.sendExpressReplacement).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Continue to top-up" }));
  expect(api.sendExpressReplacement).toHaveBeenCalledWith(
    order.id,
    {
      lineItemId: "line-1",
      file: expect.objectContaining({ fileId: REPORT_FILE.fileId, previewKey: "prepared" }),
      expectedTotalMinor: 4350,
    },
    expect.any(String),
  );
  expect(onResult).toHaveBeenCalledWith(response);
});
