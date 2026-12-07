import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { defaultPrint } from "@/lib/express";
import { useReorderJob } from "@/store/reorderJob";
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
  deadlineDays: jest.fn(async () => ({ days: [] })),
  recordFunnel: jest.fn(async () => undefined),
  discardExpressDraft: jest.fn(async () => undefined),
  productCategoriesNow: jest.fn(() => []),
}));

// UX review C-12: no shop could take an Express plan, and "Order the regular
// way" opened a page whose plan cards were Express again. It now starts the
// regular order for the plans product itself.
it("starts a regular plans order, not a page of Express cards", async () => {
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  seedWhoPrints({
    fulfilment: "pickup",
    printers: printersRead([off]),
    shops: [],
    prints: [{ ...defaultPrint(WHO_PRINTS_FILE), product: "plans", planType: "whiteprint" }],
  });
  await renderScreen(<PrinterStep />);

  await fireEvent.press(screen.getByRole("button", { name: "Order the regular way" }));
  await waitFor(() =>
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: "/request/when",
      params: { subcategory: "blueprint_cad_plotting", category: "specialized_prototyping" },
    }),
  );
  expect(mockDismissTo).not.toHaveBeenCalled();
  expect(useReorderJob.getState().job).toMatchObject({ from: "express", subcategory: "blueprint_cad_plotting" });
  // The fixture's tree has no Whiteprint card, so GRIDGO's plotting product is used and said.
  expect(useReorderJob.getState().job?.carriedLine).toMatch(/^Your plans will be ordered as /);
});
