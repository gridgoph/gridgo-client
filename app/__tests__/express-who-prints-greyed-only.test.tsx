import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

const mockDismissTo = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: mockDismissTo }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

// gridgo-client#498: shops exist but none can take this Express order. The
// map is not empty: it says so, and the regular way is one tap.
it("says no printer can take it, and Order the regular way leaves for the regular products", async () => {
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([off]), shops: [] });
  await renderScreen(<PrinterStep />);

  expect(screen.getByText("No printer can take this Express order")).toBeTruthy();
  expect(screen.getByText("1 shop near you is on the map, but can't take this Express order. Tap it to see why.")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Order the regular way" }));
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith("/(tabs)/docs"));
  expect(useExpress.getState().leaving).toBe(true);
});
