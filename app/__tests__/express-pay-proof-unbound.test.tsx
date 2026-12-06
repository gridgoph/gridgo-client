import { act, screen } from "@testing-library/react-native";

import { AcceptFirstScreen, useAcceptFirstPayment } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { setPriceLowering } from "@/test/payStartFixtures";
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

// Final review of #558, item 1: a receipt with no recorded amount (added before this version) is
// never sent with today's amount; the client adds it again, which binds it to the amount on screen.
it("does not send a receipt that has no amount of its own, and asks for it again", async () => {
  await act(async () => {
    useAcceptFirstPayment.getState().bind("signed-out:order_1");
    useAcceptFirstPayment.getState().setProof({ phase: "stored", fileId: "old_proof", fileName: "receipt.png", localUri: null, error: null, progress: 1 });
    useAcceptFirstPayment.getState().setReference("1234567890");
  });
  setPriceLowering(false);
  await renderScreen(screenFor(acceptedOrder([QR_OPTION])));
  expect(await screen.findByText("Add your receipt again so GRIDGO knows it is for ₱43.50.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send receipt" }).props.accessibilityState?.disabled).toBe(true);
});
