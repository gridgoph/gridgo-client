import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { defaultPrint } from "@/lib/express";
import { useExpress } from "@/store/express";
import { useReorderJob } from "@/store/reorderJob";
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
  // No card in the tree names Blue paper: only the carried card can say which product it is.
  productCategoriesNow: jest.fn(() => []),
}));

// Review of #564, finding 5: a Blue paper card's own product is carried
// through Express, so the regular order is for that card, never a generic
// plotting product.
it("starts the regular order for the plan card the client opened Express from", async () => {
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  seedWhoPrints({
    fulfilment: "pickup",
    printers: printersRead([off]),
    shops: [],
    prints: [{ ...defaultPrint(WHO_PRINTS_FILE), product: "plans", planType: "blue_paper" }],
  });
  useExpress.getState().presetPlan("blue_paper", { category: "specialized_prototyping", subcategory: "digital_blueprint_white_paper" });
  await renderScreen(<PrinterStep />);

  await fireEvent.press(screen.getByRole("button", { name: "Order the regular way" }));
  await waitFor(() =>
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: "/request/when",
      params: { subcategory: "digital_blueprint_white_paper", category: "specialized_prototyping" },
    }),
  );
  expect(useReorderJob.getState().job?.subcategory).toBe("digital_blueprint_white_paper");
});
