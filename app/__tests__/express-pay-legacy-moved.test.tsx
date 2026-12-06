import { screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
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

const screenFor = (order: api.Order, onResult = jest.fn()) => (
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} openReceipt onResult={onResult} onShowOrder={jest.fn()} onRead={jest.fn()} />
);

// Review of #558, finding 1: an older-GRIDGO QR keeps its amount even when a read alone changes it.
it("a QR's amount never follows a later read: the QR is hidden and the change is said", async () => {
  const view = await renderScreen(screenFor(acceptedOrder([QR_OPTION])));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  await view.rerender(screenFor(acceptedOrder([QR_OPTION], {}, { totalMinor: 2900 })));
  expect(await screen.findByText("The shop changed the price to ₱29.00.")).toBeTruthy();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
  expect(screen.queryByRole("button", { name: "Send receipt" })).toBeNull();
});
