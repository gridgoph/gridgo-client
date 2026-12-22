import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { useAcceptFirstPayment } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { seedRequest } from "@/test/acceptFirstFixtures";
import { releasedRejection, releasedResent } from "@/test/receiptRejectionFixtures";
import { receiptScreen } from "@/test/receiptResend";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), payExpress: jest.fn() }));

it("lets the client correct a read reference and sends only the corrected value", async () => {
  seedRequest();
  setServiceFeeSwitch(true);
  const order = releasedRejection("production");
  const resent = releasedResent();
  jest.mocked(api.payExpress).mockResolvedValue({ orderId: order.id, state: resent.state, expressOrder: resent.expressOrder! });
  await renderScreen(receiptScreen(order));
  await act(async () => {
    const draft = useAcceptFirstPayment.getState();
    draft.setProof({ phase: "stored", fileId: "file_receipt", fileName: "receipt.png", localUri: "file:///local.png", error: null, progress: 1 });
    draft.setOcr({ status: "filled", reference: "1234567890123" });
    draft.applyOcrReference("1234567890123");
  });
  const field = await screen.findByLabelText("Reference number from your receipt");
  expect(field.props.value).toBe("1234567890123");
  expect(screen.getByRole("button", { name: "View receipt" })).toBeTruthy();
  await fireEvent.changeText(field, "QA");
  expect(screen.getByRole("button", { name: "Send new receipt" })).toBeDisabled();
  expect(screen.getByRole("alert", { name: /full reference/ })).toBeTruthy();
  expect(api.payExpress).not.toHaveBeenCalled();
  await fireEvent.changeText(field, " QA731XPR67280 ");
  await fireEvent.press(screen.getByRole("button", { name: "Send new receipt" }));
  await waitFor(() => expect(api.payExpress).toHaveBeenCalledWith(order.id, {
    method: "qr_ph",
    reference: "QA731XPR67280",
    proofFileId: "file_receipt",
    expectedAmountMinor: order.payments!.initial!.amountMinor,
  }));
});
