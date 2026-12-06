import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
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

// Review B5: Android Back with the location note open closes the note. It
// used to run the Express route's step-back and leave the map for Preview.
it("Android Back closes the location note before it leaves the map", async () => {
  type Handler = Parameters<typeof BackHandler.addEventListener>[1];
  const handlers: Handler[] = [];
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((_event, handler) => {
    handlers.push(handler);
    return { remove: () => handlers.splice(handlers.indexOf(handler), 1) };
  });
  const read = printersRead([printerCard()]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);
  fireEvent.press(screen.getByRole("button", { name: "Find where you are" }));
  expect(await screen.findByText(/^Location is off for GRIDGO/)).toBeTruthy();
  // The newest listener answers first, as React Native's BackHandler does.
  let consumed: boolean | null | undefined = false;
  await act(async () => {
    consumed = handlers[handlers.length - 1]?.({} as Parameters<Handler>[0]);
  });
  expect(consumed).toBe(true);
  await waitFor(() => expect(screen.queryByText(/^Location is off for GRIDGO/)).toBeNull());
  expect(handlers).toHaveLength(0);
});
