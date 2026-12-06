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

// Confirmation round, finding 1: a 502 may come after GRIDGO took the receipt. Presses twice: alone in its file.
it("a 502 is an unknown result, never a refusal, and nothing is sent again before the order is read", async () => {
  jest.mocked(api.payExpress).mockRejectedValue(new api.ApiError(502, { error: "express_payment_expired" }));
  const onRead = jest.fn();
  await renderScreen(receiptScreen(checkedRejection(), { onRead }));
  await receiptReady();
  fireEvent.press(await screen.findByRole("button", { name: "Send receipt" }));
  expect(await screen.findByText("The app could not tell whether GRIDGO got your receipt. Checking your order now.")).toBeTruthy();
  expect(screen.queryByText(/ran out|did not take/)).toBeNull();
  expect(onRead).toHaveBeenCalled();
  fireEvent.press(await screen.findByRole("button", { name: "Checking your order…" }));
  expect(api.payExpress).toHaveBeenCalledTimes(1);
});
