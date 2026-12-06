import { fireEvent, screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { useExpressShops } from "@/store/expressShops";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest, SHOP_A } from "@/test/acceptFirstFixtures";
import { servePayStart, setPriceLowering } from "@/test/payStartFixtures";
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
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={onResult} onShowOrder={jest.fn()} onRead={jest.fn()} />
);

const HOME_NO_CASH: api.ExpressPayOption = { method: "cash_at_pickup", available: false, reason: "home_printer_qr_only" };

// Review of #558, finding 2: the home printer's Pay button is the amount the client tapped. One press.
it("compares GRIDGO's held amount with the amount on the button the client tapped", async () => {
  useExpressShops.getState().remember([{ ...SHOP_A, printerType: "home", barangay: "Sample Village", location: null }]);
  const order = acceptedOrder([HOME_NO_CASH, QR_OPTION], {}, { fulfillmentMode: "delivery", dropoff: { lat: 7.06, lng: 125.6, label: "Campus Gate 2" } } as Partial<api.Order>);
  servePayStart(order, 2900);
  await renderScreen(screenFor(order));
  fireEvent.press(screen.getByRole("button", { name: "Pay ₱43.50 with QR Ph" }));
  expect(await screen.findByText("The shop changed the price to ₱29.00.")).toBeTruthy();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
});
