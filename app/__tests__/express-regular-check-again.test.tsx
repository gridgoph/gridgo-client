import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: mockReplace }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  getCart: jest.fn(async () => ({ id: "cart_a", state: "checked_out", checkedOutOrderId: "ord_a" })),
  listOrders: jest.fn(async () => []),
  askExpressPrice: jest.fn(),
  checkoutExpress: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

// Blocker A: the blocked state carries one action, Check again, which reads
// the attempt back; a placed order is opened. Nothing is re-sent.
it("opens the order an uncertain checkout placed, from Check again", async () => {
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([off]), shops: [] });
  useExpress.setState({ checkouts: { cart_a: { at: Date.now() - 60_000, open: false } } });
  await renderScreen(<PrinterStep />);

  await fireEvent.press(screen.getByRole("button", { name: "Check again" }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "ord_a" } }));
  expect(api.checkoutExpress).not.toHaveBeenCalled();
  expect(api.askExpressPrice).not.toHaveBeenCalled();
  expect(useExpress.getState().checkouts).toEqual({});
});
