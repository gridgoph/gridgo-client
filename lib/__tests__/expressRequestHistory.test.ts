import type { Order } from "@/lib/api";
import { refusalsBySupplier, requestRefusalOf } from "@/lib/expressRequestHistory";

const attempt = (id: string, previous: string | null, events: Order["expressOrder"] extends infer E ? E extends { events: infer V } ? V : never : never) =>
  ({ id, expressOrder: { events, request: { requestId: "r", attempt: 1, previousOrderId: previous, nextOrderId: null, shopInRound: 1, shopsPerRound: 3 } } }) as unknown as Order;

const orders: Record<string, Order> = {
  a1: attempt("a1", null, [{ state: "timed_out", at: "", supplierId: "shop_a" }]),
  a2: attempt("a2", "a1", [{ state: "declined", at: "", supplierId: "shop_b" }]),
  a3: attempt("a3", "a2", [{ state: "sending", at: "", supplierId: "shop_c" }]),
};
const read = async (id: string) => {
  if (!orders[id]) throw new Error("not found");
  return orders[id];
};

describe("requestRefusalOf (1210N)", () => {
  it("finds each shop's own answer on whichever attempt asked it", async () => {
    expect(await requestRefusalOf("a3", "shop_a", read)).toBe("timed_out");
    expect(await requestRefusalOf("a3", "shop_b", read)).toBe("declined");
  });
  it("is unknown when no attempt records an answer, or an attempt cannot be read", async () => {
    expect(await requestRefusalOf("a3", "shop_c", read)).toBeNull();
    expect(await requestRefusalOf("missing", "shop_a", read)).toBeNull();
  });
  it("reaches a decline on the first attempt of a long, many-round request", async () => {
    const long: Record<string, Order> = { o1: attempt("o1", null, [{ state: "declined", at: "", supplierId: "shop_1" }]) };
    for (let n = 2; n <= 60; n += 1) long[`o${n}`] = attempt(`o${n}`, `o${n - 1}`, [{ state: "timed_out", at: "", supplierId: `shop_${n}` }]);
    expect(await requestRefusalOf("o60", "shop_1", async (id) => long[id])).toBe("declined");
  });
  it("stops on a link that loops", async () => {
    const loop = { x: attempt("x", "x", []) };
    expect(await requestRefusalOf("x", "shop_a", async (id) => loop[id as "x"])).toBeNull();
  });
  it("keeps the latest answer per shop on one attempt", () => {
    expect(refusalsBySupplier([{ state: "timed_out", at: "", supplierId: "a" }, { state: "declined", at: "", supplierId: "a" }, { state: "declined", at: "" }])).toEqual({ a: "declined" });
  });
});
