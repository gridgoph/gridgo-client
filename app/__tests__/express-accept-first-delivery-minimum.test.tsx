import { MapBackdrop } from "@/components/express/AcceptFirstScreen";
import { PrinterMap } from "@/components/express/PrinterMap";
import { acceptFirstOrder, SHOP_A, SHOP_B } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: "order_1" }),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
  useFocusEffect: () => undefined,
}));
jest.mock("@/components/express/PrinterMap", () => ({ PrinterMap: jest.fn(() => null) }));

// Review of gridgo-client#576, follow-up 2: after Send the waiting screen drew
// a shop GRIDGO had put under the Deliver minimum as "Closed". It is given the
// minimum the map was read with, so its pin reads as it did on the map.
it("gives the waiting map the Deliver minimum the shops were read with", async () => {
  const under = { ...SHOP_B, selectable: false, deliveryMinimumMet: false, unavailabilityReason: "express_delivery_minimum_not_met" };
  const context = {
    place: { lat: 7.07, lng: 125.61, label: "Home", addressId: "addr_1" },
    cards: [SHOP_A, under],
    sort: "nearest" as const,
    deliveryMinimumMinor: 5000,
  };
  await renderScreen(<MapBackdrop order={acceptFirstOrder({ fulfillmentMode: "delivery" })} context={context} pickupPoint={null} />);
  expect(jest.mocked(PrinterMap).mock.calls.at(-1)?.[0]).toMatchObject({ deliveryMinimumMinor: 5000 });
});
