import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { LOCATION_DENIED } from "@/lib/deviceLocation";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printersRead, printerCard, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));
jest.mock("@/lib/deviceLocation", () => ({
  ...jest.requireActual("@/lib/deviceLocation"),
  requestCurrentLocation: jest.fn(async () => ({ status: "denied", message: jest.requireActual("@/lib/deviceLocation").LOCATION_DENIED })),
}));

// Dev end-to-end run, 6 Dec (shots 106–107): with location off the locate
// arrow did nothing at all. It asks now, and says why it cannot.
it("the locate arrow asks for the phone's location and says when it is off", async () => {
  const read = printersRead([printerCard()]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  const before = useExpress.getState().place;
  await renderScreen(<PrinterStep />);
  fireEvent.press(screen.getByRole("button", { name: "Find where you are" }));
  expect(
    await screen.findByText("Location is off for GRIDGO. Choose a saved place, or allow location in the phone's settings."),
  ).toBeTruthy();
  expect(LOCATION_DENIED).toMatch(/^Location is off/);
  // The saved place stays: a refusal is never an invented pin.
  expect(useExpress.getState().place).toEqual(before);
  expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
});
