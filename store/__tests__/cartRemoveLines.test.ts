import { ApiError } from "@/lib/api";
import { useCart } from "@/store/cart";
import { basket, basketLine } from "@/test/otherShopFixtures";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, createCart: jest.fn(), getCart: jest.fn(), removeCartLine: jest.fn() };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const STICKERS = basketLine({ name: "Stickers" });
const BOOKLETS = basketLine({ name: "Booklets" });

beforeEach(() => {
  jest.clearAllMocks();
  useCart.getState().reset();
  useCart.setState({ hydrated: true, cartId: "cart_held", cart: basket({ lines: [STICKERS, BOOKLETS] }) });
});

describe("useCart.removeLines — a cancel takes its own lines out of the basket", () => {
  it("removes only the cancelled line and keeps everything else, from GRIDGO's answer", async () => {
    api.removeCartLine.mockResolvedValue(basket({ lines: [STICKERS] }));

    await useCart.getState().removeLines([BOOKLETS.id]);

    expect(api.removeCartLine.mock.calls).toEqual([["cart_held", BOOKLETS.id]]);
    expect(useCart.getState().cart?.lines.map((line) => line.id)).toEqual([STICKERS.id]);
    expect(useCart.getState().busy).toBe(false);
    expect(api.createCart).not.toHaveBeenCalled();
  });

  it("asks nothing of GRIDGO for a line that is no longer in the basket", async () => {
    await useCart.getState().removeLines(["cline_gone"]);
    expect(api.removeCartLine).not.toHaveBeenCalled();
    expect(useCart.getState().cart?.lines).toHaveLength(2);
  });

  it("re-reads the basket when GRIDGO already removed the line", async () => {
    api.removeCartLine.mockRejectedValue(new ApiError(404, { error: "cart_line_not_found" }));
    api.getCart.mockResolvedValue(basket({ lines: [STICKERS] }));

    await useCart.getState().removeLines([BOOKLETS.id]);

    expect(api.getCart).toHaveBeenCalledWith("cart_held");
    expect(useCart.getState().cart?.lines.map((line) => line.id)).toEqual([STICKERS.id]);
  });

  it("lets go of a basket GRIDGO has already checked out", async () => {
    api.removeCartLine.mockRejectedValue(new ApiError(409, { error: "cart_checked_out" }));

    await useCart.getState().removeLines([BOOKLETS.id]);

    expect(useCart.getState().cartId).toBeNull();
    expect(useCart.getState().cart).toBeNull();
    expect(api.createCart).not.toHaveBeenCalled();
  });

  it("keeps the line and says so when the connection fails", async () => {
    api.removeCartLine.mockRejectedValue(new TypeError("Network request failed"));

    await expect(useCart.getState().removeLines([BOOKLETS.id])).rejects.toBeInstanceOf(TypeError);

    expect(useCart.getState().cart?.lines).toHaveLength(2);
    expect(useCart.getState().busy).toBe(false);
  });
});
