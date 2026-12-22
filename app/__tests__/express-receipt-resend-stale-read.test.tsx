import { act, fireEvent, screen } from "@testing-library/react-native";

import * as api from "@/lib/api";
import { resetServerClock } from "@/lib/serverClock";
import { seedRequest } from "@/test/acceptFirstFixtures";
import { releasedRejection } from "@/test/receiptRejectionFixtures";
import { receiptReady, receiptScreen } from "@/test/receiptResend";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";
import { clearExpressReceipts, useReceiptSends } from "@/store/expressReceipt";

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

// Confirmation round, finding 2: the remount case. The order read that unlocks a send must have
// STARTED after the answer went missing; a read from before does not, and a failed read offers
// Check again. Presses twice: alone in its file.
it("a stale read and a remount keep the form locked; a failed read offers Check again, not Send", async () => {
  const timeout = new Error("GRIDGO did not answer.");
  timeout.name = "TimeoutError";
  let fail: (error: Error) => void = () => undefined;
  jest.mocked(api.payExpress).mockImplementation(() => new Promise((_resolve, reject) => { fail = reject; }));
  const onRead = jest.fn();
  const order = releasedRejection("production");
  const view = await renderScreen(receiptScreen(order, { onRead }));
  await receiptReady();
  fireEvent.press(await screen.findByRole("button", { name: "Send new receipt" }));
  // The route remounts and its read leaves while the first send is still out.
  const stale = useReceiptSends.getState().readStarted(order.id);
  await act(async () => fail(timeout));
  await act(async () => useReceiptSends.getState().readSucceeded(order.id, stale));
  view.rerender(receiptScreen({ ...order }, { onRead }));
  const locked = await screen.findByRole("button", { name: "Checking your order…" });
  expect(locked.props.accessibilityState).toMatchObject({ disabled: true });
  // The read started after the missing answer fails: the way on is reading again.
  await act(async () => useReceiptSends.getState().readFailed(order.id, useReceiptSends.getState().readStarted(order.id)));
  expect(screen.queryByRole("button", { name: /Send/ })).toBeNull();
  onRead.mockClear();
  fireEvent.press(await screen.findByRole("button", { name: "Check again" }));
  expect(onRead).toHaveBeenCalledTimes(1);
  // Read, and still waiting for a receipt: it no longer says it is checking (A-40).
  await act(async () => useReceiptSends.getState().readSucceeded(order.id, useReceiptSends.getState().readStarted(order.id)));
  expect(screen.getByText("GRIDGO does not have your receipt yet. Send it again.")).toBeTruthy();
  expect(screen.queryByText(/Checking your order now/)).toBeNull();
  expect(api.payExpress).toHaveBeenCalledTimes(1);
});
