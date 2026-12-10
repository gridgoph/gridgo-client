import { screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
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

const screenFor = (order: api.Order, onResult = jest.fn()) => (
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} openReceipt onResult={onResult} onShowOrder={jest.fn()} onRead={jest.fn()} />
);

// Review of #558, finding 1. A QR's amount is fixed for that QR: an older-GRIDGO QR at ₱43.50,
// then an order read with a lower price, never turns the same QR into ₱29.00. A re-render: own file.
it("hides the QR, says the price changed and that a paid transfer is not paid again", async () => {
  const order = acceptedOrder([QR_OPTION]);
  const view = await renderScreen(screenFor(order));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  // The QR plate and, matching it, the breakdown total (7AF18935).
  expect(screen.getAllByText("₱43.50")).toHaveLength(2);
  const lowered = acceptedOrder([QR_OPTION], { priceChanges: [loweredChange({ oldTotalMinor: 4350 })] as never }, { totalMinor: 2900 });
  servePayStart(lowered, 2900);
  await view.rerender(screenFor(lowered));
  expect(await screen.findByText("The shop changed the price to ₱29.00.")).toBeTruthy();
  expect(screen.getByText("Already paid ₱43.50? Do not pay again. Message GRIDGO and keep your receipt.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Message GRIDGO" })).toBeTruthy();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
  expect(screen.queryByRole("button", { name: "Send receipt" })).toBeNull();
  expect(api.payExpress).not.toHaveBeenCalled();
});
