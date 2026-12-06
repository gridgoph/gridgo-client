import { fireEvent, screen } from "@testing-library/react-native";

import * as api from "@/lib/api";
import { resetServerClock } from "@/lib/serverClock";
import { seedRequest } from "@/test/acceptFirstFixtures";
import { releasedRejection } from "@/test/receiptRejectionFixtures";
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

// Review findings 1 and 2: the answer never came. Presses twice, so it is alone in its file.
it("says the result is unknown, reads the order, and sends nothing again until it is read", async () => {
  const timeout = new Error("GRIDGO did not answer.");
  timeout.name = "TimeoutError";
  jest.mocked(api.payExpress).mockRejectedValue(timeout);
  const onRead = jest.fn();
  await renderScreen(receiptScreen(releasedRejection("production"), { onRead }));
  await receiptReady();
  fireEvent.press(await screen.findByRole("button", { name: "Send new receipt" }));
  expect(await screen.findByText("The app could not tell whether GRIDGO got your receipt. Checking your order now.")).toBeTruthy();
  expect(onRead).toHaveBeenCalled();
  const retry = await screen.findByRole("button", { name: "Checking your order…" });
  expect(retry.props.accessibilityState).toMatchObject({ disabled: true });
  fireEvent.press(retry);
  expect(api.payExpress).toHaveBeenCalledTimes(1);
});
