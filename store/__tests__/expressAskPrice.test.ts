import * as api from "@/lib/api";
import { printerPickReady, printsKey, useExpress } from "@/store/express";
import { seedPreview } from "@/test/expressPreviewFixtures";
import { printerCard, printersRead } from "@/test/whoPrintsFixtures";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  readExpressPrinters: jest.fn(),
}));
const readPrinters = api.readExpressPrinters as jest.MockedFunction<typeof api.readExpressPrinters>;

// gridgo-api#530 review finding 5: a picked shop that lost its live rate comes
// back as an Ask price pin. Its old price must never open Pay.
it("lets go of a priced pick that GRIDGO now returns as Ask price", async () => {
  const print = seedPreview();
  const priced = printerCard({ supplierId: "shop_1" });
  useExpress.setState({ step: "printer", shops: [priced], supplierId: "shop_1", chosenShop: priced, chosenFor: printsKey([print]) });
  expect(printerPickReady(useExpress.getState())).toBe(true);

  readPrinters.mockResolvedValue(
    printersRead([
      printerCard({ supplierId: "shop_1", catalogItemIds: [], askPrice: true, expressAvailable: false, selectable: false, quote: null }),
      printerCard({ supplierId: "shop_2" }),
    ]),
  );
  // Another fulfilment: the same read the screen makes on a switch.
  useExpress.setState({ fulfilment: "delivery" });
  await useExpress.getState().loadPrinters();

  const state = useExpress.getState();
  expect(readPrinters).toHaveBeenCalled();
  expect(state.supplierId).toBeNull();
  expect(state.chosenShop).toBeNull();
  expect(state.shops?.map((card) => card.supplierId)).toEqual(["shop_2"]);
  expect(printerPickReady(state)).toBe(false);
});
