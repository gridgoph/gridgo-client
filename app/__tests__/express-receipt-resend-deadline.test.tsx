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

// Review finding 8: GRIDGO's time is read at Send, not only at the last tick. One press per file.
it("past GRIDGO's deadline nothing is sent: it says the time ran out and reads the order", async () => {
  const onRead = jest.fn();
  await renderScreen(receiptScreen(checkedRejection(), { onRead }));
  await receiptReady();
  // The screen's last tick was before the deadline; GRIDGO's clock is now ten minutes on.
  resetServerClock(10 * 60_000, true);
  fireEvent.press(await screen.findByRole("button", { name: "Send receipt" }));
  expect(await screen.findByText("The time to send a new receipt ran out. If you already paid, message GRIDGO with your receipt.")).toBeTruthy();
  expect(api.payExpress).not.toHaveBeenCalled();
  expect(onRead).toHaveBeenCalled();
});
