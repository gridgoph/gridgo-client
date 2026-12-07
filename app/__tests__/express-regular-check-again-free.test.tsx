import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  listOrders: jest.fn(async () => []),
}));

// An uncertain Ask whose shop card has gone: Check again reads the client's
// own orders, finds none from that shop, and frees the switch.
it("frees the switch once Check again proves an uncertain Ask was not placed", async () => {
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([off]), shops: [] });
  useExpress.setState({ askSends: { k: { body: { supplierId: "gone_shop" } as never, key: "idem", at: Date.now() - 10 * 60_000 } } });
  await renderScreen(<PrinterStep />);

  await fireEvent.press(screen.getByRole("button", { name: "Check again" }));
  const button = await screen.findByRole("button", { name: "Order the regular way" });
  expect(button.props.accessibilityState).toMatchObject({ disabled: false });
  expect(useExpress.getState().askSends).toEqual({});
});
