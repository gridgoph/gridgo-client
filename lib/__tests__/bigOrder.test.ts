import { checkBigOrder, type CartLineRecord, type StoredFile } from "@/lib/api";
import { cartLimitItems, expressLimitItems } from "@/lib/bigOrder";
import { defaultPrint } from "@/lib/express";

it("checks packs, pages, colour sheets and loose items in the API's units", () => {
  const page = { pricingUnit: "per_page", subcategoryCode: "document_printing" };
  const lines = [
    { quantity: 10, listing: { pricingUnit: "per_package", packageQty: 100, subcategoryCode: "flyers" } },
    { quantity: 2, listing: page, documentPages: { printed: 4 }, measurement: { pages: 9 } },
    { quantity: 3, listing: page, measurement: { pages: 5 } },
    { quantity: 2, listing: page, colourPricing: { totalSheets: 40 } },
    { quantity: 50, listing: { templateData: { addProductsServiceId: "ap_shirts" } } },
    { quantity: 4, listing: null },
  ] as CartLineRecord[];
  expect(cartLimitItems(lines)).toEqual([
    { quantity: 1000, subcategoryCode: "flyers" },
    { quantity: 63, subcategoryCode: "document_printing" },
    { quantity: 50, serviceId: "ap_shirts" },
  ]);
});

it("counts selected pages and copies across files, preferring GRIDGO's total", () => {
  const files = ["a", "b"].map((fileId) => ({ fileId, detected: { pageCount: 20 } } as StoredFile));
  const prints = files.map((file) => ({ ...defaultPrint(file), copies: 5, pageRange: "1-10" }));
  expect(expressLimitItems(prints, files)).toEqual([{ express: "documents", quantity: 100 }]);
  expect(expressLimitItems(prints, [])).toEqual([]);
  expect(expressLimitItems([{ ...prints[0], product: "plans" }], [], 125)).toEqual([{ express: "plans", quantity: 125 }]);
});

it("posts only the check items to the client route", async () => {
  const items = [{ express: "plans", quantity: 100 }];
  const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue({
    ok: true, status: 200, text: async () => JSON.stringify({ isBigOrder: true, triggers: [] }),
  } as Response);
  try {
    await expect(checkBigOrder(items)).resolves.toMatchObject({ isBigOrder: true });
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/me\/big-order-limits\/check$/),
      expect.objectContaining({ method: "POST", body: JSON.stringify({ items }) }));
  } finally {
    fetchMock.mockRestore();
  }
});
