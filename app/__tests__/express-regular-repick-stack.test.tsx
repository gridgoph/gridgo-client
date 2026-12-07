import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import HowSoonScreen from "@/app/request/how-soon";
import { PrinterStep } from "@/components/express/PrinterStep";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

const mockReplace = jest.fn();
const mockDismiss = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: mockDismiss, replace: mockReplace }),
  useLocalSearchParams: () => ({}),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  deadlineDays: jest.fn(async () => ({ days: [] })),
  recordFunnel: jest.fn(async () => undefined),
  discardExpressDraft: jest.fn(async () => undefined),
}));

// Blocker C: a question left open elsewhere in the stack is not this
// Express's parent. Only Express itself is replaced.
it("replaces only Express when it was not opened from the question", async () => {
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([off]), shops: [] });
  // An unrelated question left open lower in the stack (a new job, then the inbox, then a re-pick).
  await renderScreen(
    <>
      <HowSoonScreen />
      <PrinterStep />
    </>,
  );

  await fireEvent.press(screen.getByRole("button", { name: "Order the regular way" }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalled());
  expect(mockDismiss).not.toHaveBeenCalled();
});
