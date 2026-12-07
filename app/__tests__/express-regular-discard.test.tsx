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
  deadlineDays: jest.fn(async () => ({ days: [] })),
  recordFunnel: jest.fn(async () => undefined),
  discardExpressDraft: jest.fn(async () => undefined),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

// Review of #564, finding 3: the client's own unplaced draft is discarded on
// the switch, so a voucher it holds is released.
it("discards the client's own Express draft when switching to the regular way", async () => {
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([off]), shops: [] });
  useExpress.setState({ draft: { status: "ready", key: "k", draft: { cartId: "cart_draft" } as never } });
  await renderScreen(<PrinterStep />);

  await fireEvent.press(screen.getByRole("button", { name: "Order the regular way" }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalled());
  expect(api.discardExpressDraft).toHaveBeenCalledWith("cart_draft");
});
