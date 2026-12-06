import { fireEvent, screen } from "@testing-library/react-native";

import * as api from "@/lib/api";
import { resetServerClock } from "@/lib/serverClock";
import { seedRequest } from "@/test/acceptFirstFixtures";
import { checkedRejection } from "@/test/receiptRejectionFixtures";
import { receiptReady, receiptScreen } from "@/test/receiptResend";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";
import { clearExpressReceipts } from "@/store/expressReceipt";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: mockPush, replace: jest.fn(), dismissTo: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), payExpress: jest.fn() }));

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
  resetServerClock(0, true);
  clearExpressReceipts();
});

// Review finding 1: a checked retry refused because the order moved on. One press per file.
it("says the order moved on, never that the payment is in, and reads the order", async () => {
  jest.mocked(api.payExpress).mockRejectedValue(new api.ApiError(409, { error: "express_payment_not_due" }));
  const onRead = jest.fn();
  await renderScreen(receiptScreen(checkedRejection(), { onRead }));
  await receiptReady();
  fireEvent.press(await screen.findByRole("button", { name: "Send receipt" }));
  expect(await screen.findByText("This order moved on before your receipt arrived. Here is where it stands now.")).toBeTruthy();
  expect(screen.queryByText(/already in/)).toBeNull();
  expect(onRead).toHaveBeenCalled();
});
