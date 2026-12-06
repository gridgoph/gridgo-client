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

// Review finding 2: two mounted forms for the same order and rejection. Presses twice: alone in its file.
it("a second mounted form cannot send while the first one's receipt is in flight", async () => {
  jest.mocked(api.payExpress).mockImplementation(() => new Promise(() => undefined));
  const order = releasedRejection("production");
  await renderScreen(
    <>
      {receiptScreen(order)}
      {receiptScreen(order)}
    </>,
  );
  await receiptReady();
  const [first, second] = await screen.findAllByRole("button", { name: "Send new receipt" });
  fireEvent.press(first);
  fireEvent.press(second);
  expect(api.payExpress).toHaveBeenCalledTimes(1);
});
