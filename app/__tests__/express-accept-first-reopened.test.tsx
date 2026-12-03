import { screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import type * as api from "@/lib/api";
import { acceptFirstOrder, FIXED_NOW, SHOP_A, SHOP_B } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";
import { useExpressRequest } from "@/store/expressRequest";
import { useExpressShops } from "@/store/expressShops";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
const mockMap = jest.fn();
jest.mock("@/components/DeliveryMap", () => ({
  DeliveryMap: (props: unknown) => {
    mockMap(props);
    return null;
  },
}));

// Review of #517 (C-07): reopened from Orders, without the request's map in
// memory, the price check put its only pin on the shop that did not answer.
// No presses in this file (RNTL 14 on React 19).

const OLD_SHOP_PIN = { lat: 7.05, lng: 125.59, label: "Old shop" };
const OFFERED_AT = { lat: 7.11, lng: 125.63 };

const offer = (totals: { totalMinor: number; previousTotalMinor: number }): api.ExpressReroute => ({
  status: "price_check",
  at: "",
  expiresAt: null,
  nextOrderId: null,
  retryUntil: null,
  searchAway: null,
  options: [],
  candidate: {
    supplierId: SHOP_B.supplierId,
    name: SHOP_B.name,
    printerType: "shop",
    distanceMeters: 2000,
    readyAt: null,
    printingMinor: 1900,
    gridgoFeeMinor: 500,
    deliveryFeeMinor: 0,
    ...totals,
  },
});

const reopened = (totals = { totalMinor: 2400, previousTotalMinor: 1900 }) => (
  <AcceptFirstScreen
    order={acceptFirstOrder({ pickup: OLD_SHOP_PIN } as Partial<api.Order>, { reroute: offer(totals) })}
    previous={null}
    now={FIXED_NOW}
    onResult={jest.fn()}
    onShowOrder={jest.fn()}
  />
);

beforeEach(() => {
  mockMap.mockClear();
  setServiceFeeSwitch(true);
  useExpressRequest.setState({ requests: {} });
  useExpressShops.setState({ shops: {} });
});

it("pins the offered shop, not the one that did not answer", async () => {
  useExpressShops.getState().remember([SHOP_A, { ...SHOP_B, location: OFFERED_AT }]);
  await renderScreen(reopened());
  expect(screen.getByText("The next shop costs more")).toBeTruthy();
  const pins = mockMap.mock.calls.map(([props]) => (props as { pickup: { lat: number; lng: number } }).pickup);
  expect(pins.length).toBeGreaterThan(0);
  for (const pin of pins) expect(pin).toMatchObject(OFFERED_AT);
});

it("draws no pin rather than the old shop's when the offered shop cannot be placed", async () => {
  await renderScreen(reopened());
  expect(mockMap).not.toHaveBeenCalled();
  expect(screen.getByTestId("express-map-blank")).toBeTruthy();
});

it("says an offer at the same price costs the same, never more", async () => {
  await renderScreen(reopened({ totalMinor: 1900, previousTotalMinor: 1900 }));
  expect(screen.getByText("The next shop costs the same")).toBeTruthy();
  expect(screen.queryByText("The next shop costs more")).toBeNull();
  expect(screen.queryByText(/pricier/)).toBeNull();
  expect(screen.queryByText("Same price or cheaper? We send it on our own, no tap needed.")).toBeNull();
});
