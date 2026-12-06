import { fireEvent, screen } from "@testing-library/react-native";
import { BackHandler } from "react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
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

// Confirmation of review B5: with Alerts opened on top of the map, Android
// Back belongs to Alerts. The note's handler is registered only while the
// Printer step is focused, and again when it is back.
it("leaves Back to the screen on top while the map is not focused", async () => {
  type Handler = Parameters<typeof BackHandler.addEventListener>[1];
  const handlers: Handler[] = [];
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((_event, handler) => {
    handlers.push(handler);
    return { remove: () => handlers.splice(handlers.indexOf(handler), 1) };
  });
  const read = printersRead([printerCard()]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  const view = await renderScreen(<PrinterStep focused />);
  fireEvent.press(screen.getByRole("button", { name: "Find where you are" }));
  expect(await screen.findByText(/^Location is off for GRIDGO/)).toBeTruthy();
  expect(handlers).toHaveLength(1);
  await view.rerender(<PrinterStep focused={false} />);
  expect(handlers).toHaveLength(0);
  await view.rerender(<PrinterStep focused />);
  expect(handlers).toHaveLength(1);
});
