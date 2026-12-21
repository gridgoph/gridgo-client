import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";
import { closedShopCard, openShopCard, setShopProfileSwitch } from "@/test/shopProfileFixtures";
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

function seedMap() {
  const open = openShopCard();
  const closed = closedShopCard();
  const read = printersRead([open, closed]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: [open] });
}

const tapPin = (id: string) =>
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id }) } });

// Offline: a closed pin's profile says so with Try again; an open shop's card works as today, without photos.
it("offline, the profile says it did not load and the open card is unchanged", async () => {
  setShopProfileSwitch(true);
  jest.mocked(api.getShopProfile).mockRejectedValue(new TypeError("Network request failed"));
  seedMap();
  await renderScreen(<PrinterStep />);
  tapPin("shop_closed");
  expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
  tapPin("shop_b");
  expect(await screen.findByRole("button", { name: "Review order" })).toBeTruthy();
  expect(screen.queryByTestId("shop-sheet-preview")).toBeNull();
});
