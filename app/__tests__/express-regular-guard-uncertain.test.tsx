import { screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { REGULAR_BLOCKED } from "@/lib/howSoon";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: jest.fn(), navigate: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), listAddresses: jest.fn(async () => []) }));

// An Ask whose outcome is unknown stays until its own answer: only Orders is offered.
it("keeps the switch closed for an Ask whose outcome is unknown", async () => {
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([off]), shops: [] });
  useExpress.setState({ askSends: { k: { body: {} as never, key: "idem" } } });
  await renderScreen(<PrinterStep />);

  expect(screen.queryByRole("button", { name: "Order the regular way" })).toBeNull();
  expect(screen.getByText(REGULAR_BLOCKED)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Open my orders" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Check again" })).toBeNull();
});
