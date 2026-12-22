import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { create } from "zustand";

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
const mockGetDocument = jest.fn(async () => ({ canceled: true, assets: null }));
jest.mock("@/lib/nativeModules", () => ({
  ...jest.requireActual("@/lib/nativeModules"),
  getDocumentPickerNative: () => ({ getDocumentAsync: mockGetDocument }),
  getImagePickerNative: () => null,
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), payExpress: jest.fn() }));

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
  resetServerClock(0, true);
  clearExpressReceipts();
});

// Confirmation round, finding 7: a form left mounted under another order's form. One press: last.
it("shows its saved screenshot after the other form closes, and can pick a replacement", async () => {
  const a = releasedRejection("production");
  const b = { ...releasedRejection("production"), id: "order_2" } as api.Order;
  // A stays mounted at the same place throughout, as a screen under a pushed one does. The stack
  // moves through a store: a plain rerender after a store write is dropped under RNTL (AGENTS.md).
  const useTop = create<{ top: boolean }>(() => ({ top: false }));
  function Stack() {
    const top = useTop((state) => state.top);
    return (
      <>
        {receiptScreen(a)}
        {top ? receiptScreen(b) : null}
      </>
    );
  }
  await renderScreen(<Stack />);
  await receiptReady();
  // Order B's form opens on top, then closes.
  await act(async () => useTop.setState({ top: true }));
  expect(await screen.findAllByRole("button", { name: "Send new receipt" })).toHaveLength(2);
  await act(async () => useTop.setState({ top: false }));
  expect(await screen.findByText("Receipt added")).toBeTruthy();
  expect(screen.getByDisplayValue("1234567890")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Change" }));
  await waitFor(() => expect(mockGetDocument).toHaveBeenCalledTimes(1));
});
