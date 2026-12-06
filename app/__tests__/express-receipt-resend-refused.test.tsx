import { act, fireEvent, screen } from "@testing-library/react-native";

import { AcceptFirstScreen, useAcceptFirstPayment } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { FIXED_NOW, seedRequest } from "@/test/acceptFirstFixtures";
import { releasedRejection } from "@/test/receiptRejectionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), payExpress: jest.fn() }));

// gridgo-api#573: GRIDGO refuses the new receipt because the order moved on. One press per file.

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
});

it("says the refusal in plain words, keeps the receipt, and reads the order again", async () => {
  jest.mocked(api.payExpress).mockRejectedValue(new api.ApiError(409, { error: "express_payment_not_due" }));
  const onRead = jest.fn();
  const onResult = jest.fn();
  await renderScreen(
    <AcceptFirstScreen order={releasedRejection("production")} previous={null} now={FIXED_NOW} onResult={onResult} onShowOrder={jest.fn()} onRead={onRead} />,
  );
  await act(async () => {
    useAcceptFirstPayment.getState().setProof({ phase: "stored", fileId: "file_receipt", fileName: "receipt.png", localUri: null, error: null, progress: 1 });
    useAcceptFirstPayment.getState().setReference("1234567890");
  });
  fireEvent.press(await screen.findByRole("button", { name: "Send new receipt" }));
  expect(await screen.findByText("GRIDGO is not taking a new receipt on this order right now. Here is where it stands.")).toBeTruthy();
  expect(onRead).toHaveBeenCalled();
  expect(onResult).not.toHaveBeenCalled();
  expect(useAcceptFirstPayment.getState().proof.fileId).toBe("file_receipt");
});
