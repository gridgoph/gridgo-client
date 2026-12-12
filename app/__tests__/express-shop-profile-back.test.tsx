import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { BackHandler } from "react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { takeExpressBack } from "@/lib/expressBack";
import { renderScreen } from "@/test/renderScreen";
import { closedProfileOf, closedShopCard, openShopCard, setShopProfileSwitch } from "@/test/shopProfileFixtures";
import { printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  deadlineDays: jest.fn(async () => ({ days: [] })),
  recordFunnel: jest.fn(async () => undefined),
  discardExpressDraft: jest.fn(async () => undefined),
  getShopProfile: jest.fn(),
}));

// Review of #619, F4: the profile reads as a screen of its own, so Android Back
// closes it back to the map, like its ✕, instead of leaving the Express step.
it("Android Back closes the shop profile and stays on the map", async () => {
  type Handler = Parameters<typeof BackHandler.addEventListener>[1];
  const handlers: Handler[] = [];
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((_event, handler) => {
    handlers.push(handler);
    return { remove: () => handlers.splice(handlers.indexOf(handler), 1) };
  });
  setShopProfileSwitch(true);
  jest.mocked(api.getShopProfile).mockResolvedValue(closedProfileOf());
  const open = openShopCard();
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([open, closedShopCard()]), shops: [open] });
  await renderScreen(<PrinterStep />);
  expect(handlers).toHaveLength(0);
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_closed" }) } });
  expect(await screen.findByTestId("shop-profile")).toBeTruthy();
  expect(handlers).toHaveLength(1);
  // The route's own Back (the iOS swipe, N6) is held for the profile too.
  let held = false;
  await act(async () => {
    held = takeExpressBack();
  });
  expect(held).toBe(true);
  await waitFor(() => expect(screen.queryByTestId("shop-profile")).toBeNull());
  expect(takeExpressBack()).toBe(false);
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_closed" }) } });
  expect(await screen.findByTestId("shop-profile")).toBeTruthy();
  expect(handlers).toHaveLength(1);
  // F1: the map's filter chips step aside while the profile covers the map.
  expect(screen.queryByRole("checkbox", { name: "Verified" })).toBeNull();
  // The newest listener answers first, as React Native's BackHandler does.
  let consumed: boolean | null | undefined = false;
  await act(async () => {
    consumed = handlers[handlers.length - 1]?.({} as Parameters<Handler>[0]);
  });
  expect(consumed).toBe(true);
  await waitFor(() => expect(screen.queryByTestId("shop-profile")).toBeNull());
  expect(screen.getByTestId("printer-map")).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: "Verified" })).toBeTruthy();
  expect(handlers).toHaveLength(0);
  expect(takeExpressBack()).toBe(false);
});
