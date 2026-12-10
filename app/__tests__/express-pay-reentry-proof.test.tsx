import { act, screen } from "@testing-library/react-native";

import { AcceptFirstScreen, useAcceptFirstPayment } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { servePayStart, setPriceLowering } from "@/test/payStartFixtures";
import { loweredChange } from "@/test/priceDiscussionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), payExpress: jest.fn() }));

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
  setPriceLowering(true);
});

const screenFor = (order: api.Order, openReceipt = false) => (
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} onRead={jest.fn()} openReceipt={openReceipt} />
);

// Confirmation review of #558, item 1: a ₱43.50 proof attached, Pay left, the order lowered to ₱29.00,
// Pay opened again. The earlier receipt is never sent as ₱29.00. A remount: own file.
it("on re-entry, a receipt added for an earlier amount stops at the price-changed notice", async () => {
  const view = await renderScreen(screenFor(acceptedOrder([QR_OPTION]), true));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  // The QR plate and, matching it, the breakdown total (7AF18935).
  expect(screen.getAllByText("₱43.50")).toHaveLength(2);
  await act(async () => {
    useAcceptFirstPayment.getState().setProof({ phase: "stored", fileId: "proof_of_4350", fileName: "receipt.png", localUri: null, error: null, progress: 1 });
    useAcceptFirstPayment.getState().setReference("1234567890");
  });
  await view.unmount();
  const lowered = acceptedOrder([QR_OPTION], { priceChanges: [loweredChange({ oldTotalMinor: 4350 })] as never }, { totalMinor: 2900 });
  servePayStart(lowered, 2900);
  await renderScreen(screenFor(lowered, true));
  expect(await screen.findByText("The shop changed the price to ₱29.00.")).toBeTruthy();
  expect(screen.getByText("Already paid ₱43.50? Do not pay again. Message GRIDGO and keep your receipt.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Send receipt" })).toBeNull();
  expect(api.payExpress).not.toHaveBeenCalled();
});
