import { fireEvent, screen } from "@testing-library/react-native";

import { resetServerClock } from "@/lib/serverClock";
import { seedRequest } from "@/test/acceptFirstFixtures";
import { releasedRejection } from "@/test/receiptRejectionFixtures";
import { receiptReady, receiptScreen } from "@/test/receiptResend";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";
import { clearExpressReceipts, useAcceptFirstPayment } from "@/store/expressReceipt";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() }),
}));

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
  resetServerClock(0, true);
  clearExpressReceipts();
});
afterEach(() => jest.restoreAllMocks());

// Closing review of gridgo-client#557, 1a: through the real payExpress, an HTML page with a 200
// is not a payment result. One press per file.
it("an unreadable 200 keeps the receipt, reads the order and never hands on a result", async () => {
  jest.spyOn(global, "fetch").mockResolvedValue(new Response("<html><body>OK</body></html>", { status: 200 }));
  const onResult = jest.fn();
  const onRead = jest.fn();
  await renderScreen(receiptScreen(releasedRejection("production"), { onResult, onRead }));
  await receiptReady();
  fireEvent.press(await screen.findByRole("button", { name: "Send new receipt" }));
  expect(await screen.findByText("The app could not tell whether GRIDGO got your receipt. Checking your order now.")).toBeTruthy();
  expect(onResult).not.toHaveBeenCalled();
  expect(onRead).toHaveBeenCalled();
  expect(useAcceptFirstPayment.getState().proof.fileId).toBe("file_receipt");
});
