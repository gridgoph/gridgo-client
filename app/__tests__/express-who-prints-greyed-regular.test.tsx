import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockDismissTo = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), dismissTo: mockDismissTo, dismiss: jest.fn(), replace: mockReplace }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  deadlineDays: jest.fn(async () => ({ days: [] })),
  recordFunnel: jest.fn(async () => undefined),
  discardExpressDraft: jest.fn(async () => undefined),
}));

// The greyed shop's own "Order the regular way" (PrinterCard) is the same
// start as the button under an empty map: the regular flow, never Docs.
it("starts the regular order from a greyed shop's card", async () => {
  const near = printerCard({ supplierId: "near", name: "Near Print", distanceMeters: 400 });
  const off = printerCard({
    supplierId: "off",
    name: "Sample Paper Shop",
    distanceMeters: 900,
    location: { lat: 7.075, lng: 125.615 },
    expressAvailable: false,
    unavailableReason: "express_off",
    selectable: false,
  });
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([near, off]), shops: [near] });
  await renderScreen(<PrinterStep />);

  await fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "off" }) } });
  await fireEvent.press(await screen.findByRole("button", { name: "Order the regular way" }));
  await waitFor(() =>
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: "/request/when",
      params: { subcategory: "document_printing", category: "document_publication" },
    }),
  );
  expect(mockDismissTo).not.toHaveBeenCalled();
  expect(mockPush).not.toHaveBeenCalledWith("/express");
});
