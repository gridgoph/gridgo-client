import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { defaultPrint } from "@/lib/express";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { WHO_PRINTS_FILE, printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

const mockDismissTo = jest.fn();
const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: mockDismissTo, replace: mockReplace }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

// UX review C-12: no shop could take an Express plan, and "Order the regular
// way" opened Docs, which has no plan product. Plans leave for Specialized &
// prototyping, where Blueprint & CAD plotting is ordered.
it("sends plans to Specialized & prototyping, not Docs", async () => {
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  seedWhoPrints({
    fulfilment: "pickup",
    printers: printersRead([off]),
    shops: [],
    prints: [{ ...defaultPrint(WHO_PRINTS_FILE), product: "plans" }],
  });
  await renderScreen(<PrinterStep />);

  fireEvent.press(screen.getByRole("button", { name: "Order the regular way" }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/request/specialized_prototyping"));
  expect(mockDismissTo).not.toHaveBeenCalled();
});
