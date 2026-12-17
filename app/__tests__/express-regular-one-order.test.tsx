import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { defaultPrint } from "@/lib/express";
import { draftFor, useOrderResume } from "@/store/orderResume";
import { useSession } from "@/store/session";
import { setFlows } from "@/test/flowSwitches";
import { renderScreen } from "@/test/renderScreen";
import { WHO_PRINTS_FILE, printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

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
  productCategoriesNow: jest.fn(() => []),
}));

// "Order the regular way" opened the old date step. In the one flow it carries the file to that product.
it.each([
  ["documents", "document_publication", "ap_document_printing"],
  ["plans", "specialized_prototyping", "ap_plans"],
])("orders Express %s the regular way in the one order flow", async (product, category, serviceId) => {
  mockReplace.mockClear();
  useOrderResume.getState().reset();
  useSession.setState({ user: { id: "client_1", role: "client" } as never });
  setFlows({ one: true });
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  seedWhoPrints({
    fulfilment: "pickup",
    printers: printersRead([off]),
    shops: [],
    prints: [{ ...defaultPrint(WHO_PRINTS_FILE), ...(product === "plans" ? { product: "plans", planType: "whiteprint" } : {}) } as never],
  });
  await renderScreen(<PrinterStep />);

  await fireEvent.press(screen.getByRole("button", { name: "Order the regular way" }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: "/services", params: { category, resume: "1" } }));
  expect(draftFor("client_1")).toMatchObject({ product: serviceId, step: "files", fileIds: [WHO_PRINTS_FILE.fileId] });
});
