import { screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

// gridgo-client#548: "Finish paying" opens the QR receipt itself, not Cash or the intro panel. No presses.

const CASH: api.ExpressPayOption = { method: "cash_at_pickup", available: true, reason: null };
const HOME_NO_CASH: api.ExpressPayOption = { method: "cash_at_pickup", available: false, reason: "home_printer_qr_only" };

const screenFor = (order: api.Order, openReceipt: boolean) => (
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} openReceipt={openReceipt} />
);

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
});

it("a counter order whose default is Cash opens on the QR receipt", async () => {
  await renderScreen(screenFor(acceptedOrder([CASH, QR_OPTION]), true));
  expect(screen.getByText("Add your receipt")).toBeTruthy();
  expect(screen.getByRole("tab", { name: "QR Ph" }).props.accessibilityState).toMatchObject({ selected: true });
});

it("without it, the same order still opens on Cash as before", async () => {
  await renderScreen(screenFor(acceptedOrder([CASH, QR_OPTION]), false));
  expect(screen.queryByText("Add your receipt")).toBeNull();
});

it("a home printer's pickup point skips its intro straight to the receipt", async () => {
  const order = acceptedOrder([HOME_NO_CASH, QR_OPTION], {
    money: { printingMinor: 2400, extrasMinor: 0, gridgoFeeMinor: 500, feeRule: { minimumMinor: 500, rateBasisPoints: 2000, applied: "minimum", roundTotalUpToMinor: 50 }, deliveryFeeMinor: null, discountMinor: 0, totalMinor: 2900, printedPages: 12 },
    pickupPoint: { kind: "guardhouse", description: "Green gate by the chapel", lat: 7.06, lng: 125.6, barangay: "Sample Village", distanceMeters: 450, walkingTimeMinutes: 6, onlyVisibleToYou: true },
  }, { totalMinor: 2900 });
  await renderScreen(screenFor(order, true));
  expect(screen.getByText("Add your receipt")).toBeTruthy();
  expect(screen.queryByText("Pickup point unlocked")).toBeNull();
});
