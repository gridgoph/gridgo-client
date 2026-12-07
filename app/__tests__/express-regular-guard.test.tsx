import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { REGULAR_BLOCKED } from "@/lib/howSoon";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: mockReplace, navigate: mockNavigate }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  discardExpressDraft: jest.fn(async () => undefined),
}));

// Review of #564: while an Express request may still be going through, the
// regular way is replaced by one line and one action that opens Orders.
it("replaces Order the regular way with Open my orders while an Ask is out", async () => {
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([off]), shops: [] });
  useExpress.setState({ asking: "shop_2" });
  await renderScreen(<PrinterStep />);

  expect(screen.queryByRole("button", { name: "Order the regular way" })).toBeNull();
  expect(screen.getByText(REGULAR_BLOCKED)).toBeTruthy();
  // An Ask has no exact read-back: no Check again.
  expect(screen.queryByRole("button", { name: "Check again" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Open my orders" }));
  expect(mockNavigate).toHaveBeenCalledWith("/(tabs)/orders");
  expect(mockReplace).not.toHaveBeenCalled();
  expect(useExpress.getState().leaving).toBe(false);
});
