import { screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { REGULAR_BLOCKED } from "@/lib/howSoon";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

const mockRouter = { push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  getCart: jest.fn(async () => ({ id: "cart_a", state: "checked_out", checkedOutOrderId: "ord_a" })),
  listOrders: jest.fn(async () => []),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

// Third confirmation of #564: a checkout whose outcome is unknown blocks the
// switch with Open my orders only. The map reads nothing back and, once the
// Express route is gone, schedules no request and no navigation.
it("offers only Open my orders for an unknown checkout, and does nothing after the route unmounts", async () => {
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([off]), shops: [] });
  useExpress.setState({ checkouts: { cart_a: { at: Date.now() - 60_000, open: false } } });
  const view = await renderScreen(<PrinterStep />);

  expect(screen.getByText(REGULAR_BLOCKED)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Open my orders" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Check again" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Order the regular way" })).toBeNull();

  view.unmount();
  // The Express route's unmount resets the flow, as leaving Express does today.
  useExpress.getState().reset();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(api.getCart).not.toHaveBeenCalled();
  expect(api.listOrders).not.toHaveBeenCalled();
  for (const call of Object.values(mockRouter)) expect(call).not.toHaveBeenCalled();
});
