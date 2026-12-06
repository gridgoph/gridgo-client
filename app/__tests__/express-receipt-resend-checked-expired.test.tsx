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

// Review finding 1: a checked retry refused as expired. One press per file.
it("says the time ran out and how to reach GRIDGO, never that nothing was charged, and reads the order", async () => {
  jest.mocked(api.payExpress).mockRejectedValue(new api.ApiError(409, { error: "express_payment_expired" }));
  const onRead = jest.fn();
  await renderScreen(receiptScreen(checkedRejection(), { onRead }));
  await receiptReady();
  fireEvent.press(await screen.findByRole("button", { name: "Send receipt" }));
  expect(await screen.findByText("The time to send a new receipt ran out. If you already paid, message GRIDGO with your receipt.")).toBeTruthy();
  expect(screen.queryByText(/Nothing was charged/)).toBeNull();
  expect(screen.getByRole("link", { name: "Message GRIDGO" })).toBeTruthy();
  expect(onRead).toHaveBeenCalled();
});
