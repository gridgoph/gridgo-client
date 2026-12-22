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

// Switch off: no request, no sheet change, no profile; the map is as it was.
it("with the switch off the map asks nothing and draws today's cards", async () => {
  setShopProfileSwitch(false);
  seedMap();
  await renderScreen(<PrinterStep />);
  tapPin("shop_closed");
  expect(await screen.findByText("Closed now")).toBeTruthy();
  expect(screen.queryByTestId("shop-profile")).toBeNull();
  tapPin("shop_b");
  expect(await screen.findByRole("button", { name: "Review order" })).toBeTruthy();
  expect(screen.queryByTestId("shop-sheet-preview")).toBeNull();
  expect(screen.queryByText("See shop")).toBeNull();
  expect(api.getShopProfile).not.toHaveBeenCalled();
});
