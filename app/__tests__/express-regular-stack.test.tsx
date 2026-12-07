import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

const mockReplace = jest.fn();
const mockDismiss = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), dismissTo: jest.fn(), dismiss: mockDismiss, replace: mockReplace }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  deadlineDays: jest.fn(async () => ({ days: [] })),
  recordFunnel: jest.fn(async () => undefined),
  discardExpressDraft: jest.fn(async () => undefined),
}));

// Review of #564, finding 4: the question sits under Express. The regular
// order replaces both, so back from the date goes to where the order began,
// never to a question whose tick would restart a different product.
it("replaces Express and the question under it with the date step", async () => {
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([off]), shops: [] });
  // The question opened this Express attempt (the route's `from` param).
  useExpress.getState().setOpenedFrom("how-soon");
  await renderScreen(<PrinterStep />);

  await fireEvent.press(screen.getByRole("button", { name: "Order the regular way" }));
  await waitFor(() => expect(mockPush).toHaveBeenCalled());
  expect(mockDismiss).toHaveBeenCalledWith(2);
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/request/when",
    params: { subcategory: "document_printing", category: "document_publication" },
  });
  expect(mockReplace).not.toHaveBeenCalled();
});
