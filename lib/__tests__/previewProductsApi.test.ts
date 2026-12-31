import * as api from "@/lib/api";
import {
  askProduct, askQuoteId, priceProduct, productBrief, productCart, productCartAvailable, productFileFormats, productLine,
  readProduct, selectionFor, firstChoices, shopProducts, unavailable, type Product,
} from "@/lib/previewProducts";
import { TWO_PACKS } from "@/test/productFixtures";

const product: Product = {
  id: "prod_stickers", version: 3, supplierId: "shop/one", categoryCode: "marketing_collateral", subcategoryCode: "stickers",
  name: "Round stickers", description: "Vinyl", custom: false, photos: [], formatCodes: ["pdf"], groups: [],
  pricing: { mode: "pack", packQty: 50, clientPriceMinor: 2500 }, productionTime: { mode: "same_day" }, clientFromPriceMinor: 2500,
};
const selection = { expectedVersion: 3, quantity: 2, optionIds: [], rush: false };
const pickup = { fulfillmentMode: "pickup" } as api.RequestFulfilment;
const send = jest.spyOn(api, "request");
const answer = (value: unknown) => send.mockResolvedValueOnce(value as never);
beforeEach(() => send.mockReset());

it("reads one shop's board fresh and drops another shop's product", async () => {
  answer({ items: [product, { ...product, id: "prod_other", supplierId: "two" }] });
  expect(await shopProducts("shop/one")).toEqual([product]);
  expect(send).toHaveBeenCalledWith("/preview/products?supplierId=shop%2Fone", {}, { fresh: true });
});

const UNUSABLE = [{ version: 0 }, { version: undefined }, { categoryCode: "" }, { subcategoryCode: " " }, { custom: undefined }, { pricing: undefined },
  { pricing: { mode: "pack" } }, { pricing: { mode: "pack", packQty: 1 } }, { pricing: { mode: "pack", packQty: 10001 } }];

it("leaves a product it cannot use off the list, and keeps the rest", async () => {
  const pieces = { ...product, id: "prod_each", pricing: { mode: "each", tiers: [{ minQty: 1, clientPriceMinor: 100 }] } };
  answer({ items: [...UNUSABLE.map(patch => ({ ...product, ...patch })), product, pieces] });
  expect(await shopProducts("shop/one")).toEqual([product, pieces]);
});

it("refuses a product it did not ask for or cannot read", async () => {
  answer({ item: product });
  await expect(readProduct(product.id)).resolves.toBe(product);
  for (const patch of [{ id: "prod_other" }, ...UNUSABLE]) {
    answer({ item: { ...product, ...patch } });
    await expect(readProduct(product.id)).rejects.toThrow("Unexpected product");
  }
});

it("takes only the server's own total for a price, and none for an ask", async () => {
  const time = { productionTime: product.productionTime };
  const ask: Product = { ...product, pricing: { mode: "ask" } };
  const priced = { ...time, status: "priced", clientItemSubtotalMinor: 5000 };
  const asked = { ...time, status: "ask", clientItemSubtotalMinor: null, clientExtrasMinor: 0 };
  answer({ quote: priced });
  expect(await priceProduct(product, selection)).toEqual(priced);
  expect(JSON.parse(send.mock.calls[0][1]!.body as string)).toEqual(selection);
  answer({ quote: asked });
  expect(await priceProduct(ask, selection)).toEqual(asked);
  for (const [item, quote] of [[product, asked], [ask, priced], [product, { ...priced, clientItemSubtotalMinor: 0 }],
    [product, { ...priced, clientItemSubtotalMinor: 50.5 }], [ask, { ...asked, clientExtrasMinor: -1 }]] as const) {
    answer({ quote });
    await expect(priceProduct(item, selection)).rejects.toThrow("Unexpected price");
  }
});

it("sends the reviewed total with a cart, and one key with an ask", async () => {
  answer({ cart: {} });
  // A pick-up order never carries an address left over from delivery.
  await productCart(product.id, selection, { ...pickup, dropoff: { label: "Home" } } as api.RequestFulfilment, 5000);
  expect(send.mock.calls[0][0]).toBe("/preview/products/prod_stickers/cart");
  expect(JSON.parse(send.mock.calls[0][1]!.body as string)).toEqual({ ...selection, fulfillmentMode: "pickup", expectedClientItemSubtotalMinor: 5000 });
  const body = productBrief(selection, pickup, { use: "Event", size: "A4", quantity: 9, placement: "indoor", referenceFileIds: ["f"] });
  expect(JSON.parse(body)).toEqual({ ...selection, fulfillmentMode: "pickup", use: "Event", size: "A4", placement: "indoor", referenceFileIds: ["f"] });
  answer({ quoteRequest: {} });
  await askProduct(product.id, { body, key: "one" });
  expect(send).toHaveBeenLastCalledWith("/preview/products/prod_stickers/request", { method: "POST", body, headers: { "Idempotency-Key": "one" } });
});

describe("a saved product line", () => {
  const line = (structuredSpec: object = { productSelection: TWO_PACKS }, extra = {}) =>
    ({ id: "line", listing: {}, structuredSpec, ...extra }) as unknown as api.CartLineRecord;
  const cart = (lines = [line()], state = "draft") => ({ id: "pcart_1", state, lines }) as unknown as api.Cart;

  it("is told apart from an ordinary line, and an ask keeps its quote", () => {
    for (const plain of [null, undefined, line({}), line({ productSelection: "x" }), line({ productSelection: { productId: "p" } })]) {
      expect(productLine(plain)).toBeNull();
      expect(askQuoteId(plain)).toBeNull();
    }
    expect(productLine(line())).toBe(TWO_PACKS);
    expect(askQuoteId(line({ productSelection: TWO_PACKS, quoteRequestId: "qreq_1" }))).toBeNull();
    expect(askQuoteId(line({ productSelection: { ...TWO_PACKS, mode: "ask" }, quoteRequestId: "qreq_1" }))).toBe("qreq_1");
  });

  it("is available only at the approved version, and a lost connection is not an answer", async () => {
    answer({ item: product });
    expect(await productCartAvailable(cart())).toBe(true);
    answer({ item: { ...product, version: 4 } });
    expect(await productCartAvailable(cart())).toBe(false);
    for (const error of [new api.ApiError(404, { error: "not_found" }), new api.ApiError(403, { error: "forbidden" }), new api.ApiError(409, { error: "product_stale" })]) {
      send.mockRejectedValueOnce(error);
      expect(await productCartAvailable(cart())).toBe(false);
    }
    for (const error of [new Error("offline"), new api.ApiError(500, { error: "server_error" })]) {
      send.mockRejectedValueOnce(error);
      await expect(productCartAvailable(cart())).rejects.toBe(error);
      expect(unavailable(error)).toBe(false);
    }
    send.mockClear();
    for (const closed of [cart([line()], "checked_out"), cart([line(), line()]), cart([line({})]), cart([line(undefined, { listing: null })]),
      cart([line(undefined, { unavailable: { code: "gone", optionIds: [] } })])]) expect(await productCartAvailable(closed)).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
});

it("offers only uploadable file types the product itself takes", async () => {
  const format = (code: string, extra = {}) => ({ code, displayName: code, inputKind: "file", extensions: [code], mimeTypes: ["x/" + code], active: true, ...extra });
  answer({ formats: [format("pdf"), format("png"), format("canva_link", { inputKind: "url" }), format("stl", { uploadable: false }), format("ai", { active: false })] });
  const found = await productFileFormats({ formatCodes: ["pdf", "canva_link", "stl", "ai"] });
  expect(found.map(row => row.code)).toEqual(["pdf"]);
});

it("counts packs, never pieces, in what it sends", () => {
  expect(selectionFor(product, { ...firstChoices(product), quantity: "2" })).toEqual(selection);
});
