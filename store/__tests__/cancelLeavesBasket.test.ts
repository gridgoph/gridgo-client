import { useCart } from "@/store/cart";
import { useQuotes } from "@/store/quotes";
import { useSampleBatches } from "@/store/sampleBatches";
import { basket, basketLine } from "@/test/otherShopFixtures";
import { quoteRequest } from "@/test/quoteRequest";
import { sampleBatch } from "@/test/sampleBatch";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, cancelQuoteRequest: jest.fn(), cancelSampleBatch: jest.fn(), removeCartLine: jest.fn(), getCart: jest.fn() };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

beforeEach(() => {
  jest.clearAllMocks();
  useCart.getState().reset();
  useQuotes.getState().reset();
  useSampleBatches.getState().reset();
});

describe("a cancel that has a basket behind it", () => {
  it("lets go of an accepted quote's own basket once the quote is cancelled", async () => {
    const accepted = quoteRequest({ status: "accepted", acceptedOption: "A", cartId: "cart_quote" });
    useQuotes.setState({ byId: { qreq_1: accepted } });
    useCart.setState({ hydrated: true, cartId: "cart_quote", cart: basket({ id: "cart_quote", lines: [basketLine({ name: "Shop sign" })] }) });
    api.cancelQuoteRequest.mockResolvedValue({ ...accepted, status: "cancelled" });

    await expect(useQuotes.getState().cancel("qreq_1")).resolves.toBe(true);

    expect(useCart.getState().cartId).toBeNull();
    expect(useCart.getState().cart).toBeNull();
  });

  it("keeps a basket that is not the cancelled quote's", async () => {
    useQuotes.setState({ byId: { qreq_1: quoteRequest({ status: "published" }) } });
    useCart.setState({ hydrated: true, cartId: "cart_held", cart: basket() });
    api.cancelQuoteRequest.mockResolvedValue(quoteRequest({ status: "cancelled" }));

    await useQuotes.getState().cancel("qreq_1");

    expect(useCart.getState().cartId).toBe("cart_held");
    expect(useCart.getState().cart?.lines).toHaveLength(1);
  });

  it("takes a cancelled sample batch's line out of the basket and keeps the rest", async () => {
    const batchLine = basketLine({
      name: "Flyers batch",
      sampleBatch: { draftId: "sbd_1", pricing: "held", sampleOrderId: "ord_sample", heldUntil: null },
    });
    const other = basketLine({ name: "Stickers" });
    useCart.setState({ hydrated: true, cartId: "cart_held", cart: basket({ lines: [other, batchLine] }) });
    api.cancelSampleBatch.mockResolvedValue(sampleBatch({ status: "cancelled" }));
    api.removeCartLine.mockResolvedValue(basket({ lines: [other] }));

    await expect(useSampleBatches.getState().cancel("sbd_1")).resolves.toBe(true);

    expect(api.removeCartLine.mock.calls).toEqual([["cart_held", batchLine.id]]);
    expect(useCart.getState().cart?.lines.map((line) => line.id)).toEqual([other.id]);
  });
});
