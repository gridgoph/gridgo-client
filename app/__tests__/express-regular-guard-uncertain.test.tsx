import { screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { REGULAR_WAIT_UNCERTAIN } from "@/lib/howSoon";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), listAddresses: jest.fn(async () => []) }));

// An Ask or a payment whose outcome is unknown: GRIDGO may have it, so the
// client is sent to Orders before ordering another way.
it("holds the switch while an Ask's outcome is unknown and points to Orders", async () => {
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([off]), shops: [] });
  useExpress.setState({ askSends: { k: { body: {} as never, key: "idem", at: Date.now() } } });
  await renderScreen(<PrinterStep />);

  expect(screen.getByRole("button", { name: "Order the regular way" }).props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByText(REGULAR_WAIT_UNCERTAIN)).toBeTruthy();
});
