import * as api from "@/lib/api";
import { abandonExpressDraft, useExpress } from "@/store/express";
import { useNewTotals } from "@/store/newTotals";
import { useVouchers } from "@/store/vouchers";
import { ADDED, expressVoucherServer, forgetVoucherHolds, openPricedExpress, SECOND, setCopies, shownDraft } from "@/test/expressVoucherServer";
import { printerCard } from "@/test/whoPrintsFixtures";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  createExpressDraft: jest.fn(),
  discardExpressDraft: jest.fn(),
  applyCartVoucher: jest.fn(),
  removeCartVoucher: jest.fn(),
  getCartVoucher: jest.fn(),
  listVouchers: jest.fn(),
}));

/** The voucher row on the Pay step, as PayStep wires it. */
function change(choice: { voucherId: string } | null) {
  const { draft } = useExpress.getState();
  if (draft.status !== "ready") throw new Error("no draft");
  const cartId = draft.draft.cartId;
  return useVouchers.getState().changeCartVoucher({
    cartId,
    choice,
    current: () => {
      const now = useExpress.getState().draft;
      return now.status === "ready" && now.draft.cartId === cartId;
    },
    sending: (voucherId) => useExpress.getState().noteVoucherSent(cartId, voucherId),
    adopt: (cart, voucherId) => {
      useExpress.getState().adoptQuote(cartId, cart.clientQuote!);
      useExpress.getState().chooseVoucher(voucherId);
    },
  });
}

const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

let server: ReturnType<typeof expressVoucherServer>;
beforeEach(async () => {
  jest.clearAllMocks();
  useVouchers.getState().reset();
  server = expressVoucherServer();
  await openPricedExpress();
  server.wallet.add(ADDED.id);
  await change({ voucherId: ADDED.id });
  expect(shownDraft()).toEqual({ cartId: "cart_1", totalMinor: 5400, voucherId: ADDED.id });
  server.calls.length = 0;
});

afterEach(async () => {
  forgetVoucherHolds(server);
  useNewTotals.getState().reset();
  await settle();
});

it.each([
  ["a setting", () => setCopies(2)],
  ["the shop", () => useExpress.getState().chooseShop("shop_b", printerCard({ supplierId: "shop_b" }))],
  ["the place", () => useExpress.getState().setPlace({ lat: 7.1, lng: 125.6, label: "Office", addressId: "addr_2" })],
  ["pick up or deliver", () => useExpress.getState().setFulfilment("pickup")],
])("keeps the voucher the client added when they change %s", async (_what, make) => {
  make();
  await useExpress.getState().refreshDraft();
  expect(shownDraft()).toEqual({ cartId: "cart_2", totalMinor: 5400, voucherId: ADDED.id });
  expect(server.heldBy.get(ADDED.id)).toBe("cart_2");
});

const lost = () => {
  const { draft } = useExpress.getState();
  return draft.status === "ready" ? { note: draft.voucherNote ?? null, asked: Boolean(useNewTotals.getState().asked[draft.draft.cartId]) } : null;
};
/** Holds the next call of one request back until it is answered. */
function hold(request: typeof api.createExpressDraft | typeof api.applyCartVoucher) {
  const mock = request as jest.Mock;
  const real = mock.getMockImplementation()!;
  let go!: () => void;
  const gate = new Promise<void>((resolve) => (go = resolve));
  mock.mockImplementationOnce(async (...args: unknown[]) => { await gate; return real(...args); });
  return go;
}

it("discards the replaced draft first, and asks for nothing more", async () => {
  setCopies(2);
  await useExpress.getState().refreshDraft();
  expect(server.calls).toEqual(["create cart_2", "discard cart_1", "apply cart_2"]);
  expect(lost()).toEqual({ note: null, asked: false });
});

it("sends one request per change when the client added no voucher", async () => {
  await change(null);
  useExpress.getState().reset();
  server.wallet.clear();
  await openPricedExpress();
  server.calls.length = 0;
  setCopies(2);
  await useExpress.getState().refreshDraft();
  useExpress.getState().reset();
  await settle();
  expect(server.calls).toEqual(["create cart_3"]);
});

it("keeps No voucher through a change, though GRIDGO would pick one", async () => {
  await change(null);
  expect(shownDraft()).toEqual({ cartId: "cart_1", totalMinor: 6900, voucherId: null });
  server.calls.length = 0;
  setCopies(2);
  await useExpress.getState().refreshDraft();
  expect(shownDraft()).toEqual({ cartId: "cart_2", totalMinor: 6900, voucherId: null });
  expect(server.calls).toEqual(["create cart_2", "remove cart_2"]);
  expect(lost()).toEqual({ note: null, asked: false });
});

it("says so when a voucher the client refused is on the order anyway, and tries again", async () => {
  await change(null);
  const offline = new TypeError("Network request failed");
  jest.mocked(api.removeCartVoucher).mockRejectedValueOnce(offline).mockRejectedValueOnce(offline);
  setCopies(2);
  await useExpress.getState().refreshDraft();
  expect(shownDraft()).toMatchObject({ voucherId: ADDED.id });
  expect(lost()).toEqual({ note: { text: "You chose no voucher, but one is on this order.", retry: true }, asked: true });
  await useExpress.getState().retryVoucher();
  expect(shownDraft()).toMatchObject({ voucherId: null });
  expect(lost()).toEqual({ note: null, asked: false });
});

it.each([
  ["used or expired", () => server.wallet.clear(), "The voucher you added is not on this order. It may have expired, or it is held for another order."],
  ["no better than another discount", () => { server.notBetter = true; }, "The voucher you added is not on this order. It won’t lower this total."],
])("says why, and asks for the new total, when the voucher is %s", async (_why, make, text) => {
  make();
  setCopies(2);
  await useExpress.getState().refreshDraft();
  expect(shownDraft()).toEqual({ cartId: "cart_2", totalMinor: 6900, voucherId: null });
  expect(lost()).toEqual({ note: { text, retry: false }, asked: true });
});

it("brings the voucher back on a later change once it applies again", async () => {
  server.notBetter = true;
  setCopies(2);
  await useExpress.getState().refreshDraft();
  server.notBetter = false;
  setCopies(3);
  await useExpress.getState().refreshDraft();
  expect(shownDraft()).toEqual({ cartId: "cart_3", totalMinor: 5400, voucherId: ADDED.id });
  expect(lost()).toEqual({ note: null, asked: false });
});

it("asks once more when the voucher request gets no answer", async () => {
  jest.mocked(api.applyCartVoucher).mockRejectedValueOnce(new TypeError("Network request failed"));
  setCopies(2);
  await useExpress.getState().refreshDraft();
  expect(shownDraft()).toMatchObject({ totalMinor: 5400 });
  expect(lost()).toEqual({ note: null, asked: false });
});

it("says so with Try again when the voucher request never gets through", async () => {
  const offline = new TypeError("Network request failed");
  jest.mocked(api.applyCartVoucher).mockRejectedValueOnce(offline).mockRejectedValueOnce(offline);
  setCopies(2);
  await useExpress.getState().refreshDraft();
  expect(lost()).toEqual({ note: { text: "The voucher you added is not on this order.", retry: true }, asked: true });
  await useExpress.getState().retryVoucher();
  expect(shownDraft()).toEqual({ cartId: "cart_3", totalMinor: 5400, voucherId: ADDED.id });
  expect(server.carts.cart_2.state).toBe("discarded");
});

it("tries a failed discard again, and says so when the old draft still holds the voucher", async () => {
  jest.useFakeTimers();
  try {
    const down = new api.ApiError(503, { error: "unavailable" });
    jest.mocked(api.discardExpressDraft).mockRejectedValueOnce(down);
    setCopies(2);
    const first = useExpress.getState().refreshDraft();
    await jest.advanceTimersByTimeAsync(1000);
    await first;
    expect(shownDraft()).toEqual({ cartId: "cart_2", totalMinor: 5400, voucherId: ADDED.id });

    jest.mocked(api.discardExpressDraft).mockRejectedValueOnce(down).mockRejectedValueOnce(down);
    setCopies(3);
    const second = useExpress.getState().refreshDraft();
    await jest.advanceTimersByTimeAsync(1000);
    await second;
    expect(lost()).toEqual({ note: { text: "The voucher you added is not on this order.", retry: true }, asked: true });
    await useExpress.getState().retryVoucher();
    expect(shownDraft()).toEqual({ cartId: "cart_4", totalMinor: 5400, voucherId: ADDED.id });
  } finally {
    jest.useRealTimers();
  }
});

it("ends on the last of several fast changes, with the voucher on that one only", async () => {
  const goSecond = hold(api.createExpressDraft);
  setCopies(2);
  const second = useExpress.getState().refreshDraft();
  const goThird = hold(api.applyCartVoucher);
  setCopies(3);
  const third = useExpress.getState().refreshDraft();
  await settle();
  setCopies(4);
  const fourth = useExpress.getState().refreshDraft();
  goThird();
  await Promise.all([third, fourth]);
  goSecond();
  await second;
  const shown = shownDraft() as { cartId: string };
  expect(shown).toMatchObject({ totalMinor: 5400, voucherId: ADDED.id });
  expect(server.heldBy.get(ADDED.id)).toBe(shown.cartId);
  expect(lost()).toEqual({ note: null, asked: false });
  useExpress.getState().reset();
  await settle();
  expect(server.heldBy.size).toBe(0);
});

it("carries a voucher still being added when the client changes something", async () => {
  await change(null);
  const go = hold(api.applyCartVoucher);
  const adding = change({ voucherId: ADDED.id });
  await settle();
  setCopies(2);
  await useExpress.getState().refreshDraft();
  go();
  await adding;
  expect(shownDraft()).toEqual({ cartId: "cart_2", totalMinor: 5400, voucherId: ADDED.id });
  expect(server.heldBy.get(ADDED.id)).toBe("cart_2");
});

it.each([
  ["closing Express", () => useExpress.getState().reset()],
  ["ordering the regular way", () => { abandonExpressDraft(); useExpress.getState().reset(); }],
])("lets the voucher go on %s, once", async (_how, leave) => {
  leave();
  await settle();
  expect(server.heldBy.size).toBe(0);
  expect(server.calls).toEqual(["discard cart_1"]);
});

it("lets the voucher go when the client leaves while it is being put on the next draft", async () => {
  const go = hold(api.applyCartVoucher);
  setCopies(2);
  const pending = useExpress.getState().refreshDraft();
  await settle();
  useExpress.getState().reset();
  await settle();
  go();
  await pending;
  expect(server.heldBy.size).toBe(0);
  expect(shownDraft()).toBe("idle");
});

describe("a draft being paid for", () => {
  beforeEach(() => useExpress.getState().beginExpressCheckout("cart_1", Date.now()));

  it.each(["out", "unanswered"])("is never discarded while its checkout is %s", async (how) => {
    if (how === "unanswered") useExpress.getState().settleExpressCheckout("cart_1", "unknown");
    setCopies(2);
    await useExpress.getState().refreshDraft();
    expect(lost()).toEqual({ note: { text: expect.stringContaining("held for another order"), retry: false }, asked: true });
    useExpress.getState().reset();
    // A new Express order forgets the checkout, but not that the cart may be an order.
    await openPricedExpress();
    useExpress.getState().reset();
    await settle();
    expect(server.calls).not.toContain("discard cart_1");
  });

  it("is let go once GRIDGO refuses its checkout, if the client has moved on", async () => {
    useExpress.getState().reset();
    useExpress.getState().settleExpressCheckout("cart_1", "settled");
    await settle();
    expect(server.calls).toEqual(["discard cart_1"]);
  });

  it.each([
    ["changed the order", async () => { setCopies(2); await useExpress.getState().refreshDraft(); }],
    ["started a new one", async () => { useExpress.getState().reset(); await openPricedExpress(); }],
  ])("refused after the client %s: the draft on screen keeps its own voucher", async (_what, moveOn) => {
    await moveOn();
    server.wallet.add(SECOND.id);
    await change({ voucherId: SECOND.id });
    server.calls.length = 0;
    useExpress.getState().settleExpressCheckout("cart_1", "settled");
    await settle();
    expect(server.calls).toEqual(["discard cart_1"]);
    expect(server.carts.cart_2.state).toBe("draft");
    expect(server.heldBy.get(SECOND.id)).toBe("cart_2");
    expect(shownDraft()).toEqual({ cartId: "cart_2", totalMinor: 5400, voucherId: SECOND.id });
  });

  it("refused while the next draft's voucher request is out: that draft stays, with the voucher", async () => {
    const go = hold(api.applyCartVoucher);
    setCopies(2);
    const pending = useExpress.getState().refreshDraft();
    await settle();
    useExpress.getState().settleExpressCheckout("cart_1", "settled");
    await settle();
    go();
    await pending;
    expect(server.carts.cart_1.state).toBe("discarded");
    expect(server.carts.cart_2.state).toBe("draft");
    expect(shownDraft()).toEqual({ cartId: "cart_2", totalMinor: 5400, voucherId: ADDED.id });
  });

  it("keeps its voucher when the checkout is refused and the client is still on it", async () => {
    useExpress.getState().settleExpressCheckout("cart_1", "settled");
    await settle();
    expect(server.calls).toEqual([]);
    setCopies(2);
    await useExpress.getState().refreshDraft();
    expect(shownDraft()).toMatchObject({ cartId: "cart_2", totalMinor: 5400 });
  });

  it("is left alone for good once it is an order", async () => {
    useExpress.getState().settleExpressCheckout("cart_1", "placed");
    useExpress.getState().reset();
    await settle();
    expect(server.calls).toEqual([]);
  });
});

describe("a slow connection", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  /** No answer until the caller gives up, or for the 20 seconds every request has. */
  const hang = (signal?: AbortSignal) => new Promise<never>((_, reject) => {
    signal?.addEventListener("abort", () => reject(Object.assign(new Error("Request cancelled"), { name: "AbortError" })));
    setTimeout(() => reject(Object.assign(new Error("Connection"), { name: "TimeoutError" })), 20_000);
  });
  async function priceWait() {
    const from = Date.now();
    setCopies(2);
    let took = 0;
    const done = useExpress.getState().refreshDraft().then(() => { took = Date.now() - from; });
    await jest.advanceTimersByTimeAsync(100_000);
    await done;
    return took;
  }

  it("a discard with no answer holds the price for 11 seconds at most", async () => {
    jest.mocked(api.discardExpressDraft).mockImplementation((_cartId, signal) => hang(signal));
    expect(await priceWait()).toBe(11_000);
    expect(lost()).toEqual({ note: { text: "The voucher you added is not on this order.", retry: true }, asked: true });
  });

  it("31 seconds when the voucher request has no answer either", async () => {
    jest.mocked(api.discardExpressDraft).mockImplementation((_cartId, signal) => hang(signal));
    jest.mocked(api.applyCartVoucher).mockImplementation(() => hang());
    expect(await priceWait()).toBe(31_000);
    expect(lost()).toMatchObject({ note: { retry: true }, asked: true });
  });

  it("a discard tried again after the client left does not touch the draft of the next order", async () => {
    jest.mocked(api.discardExpressDraft).mockRejectedValueOnce(new TypeError("Network request failed"));
    useExpress.getState().reset();
    server.wallet.add(SECOND.id);
    await openNextOrder();
    await jest.advanceTimersByTimeAsync(5000);
    expect(server.carts.cart_1.state).toBe("discarded");
    expect(server.carts.cart_2.state).toBe("draft");
    expect(shownDraft()).toEqual({ cartId: "cart_2", totalMinor: 5400, voucherId: SECOND.id });
  });

  async function openNextOrder() {
    const opened = openPricedExpress();
    await jest.advanceTimersByTimeAsync(2000);
    await opened;
    await change({ voucherId: SECOND.id });
  }
});
