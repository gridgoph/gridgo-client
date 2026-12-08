import { act, renderHook } from "@testing-library/react-native";

import { useAskShop } from "@/hooks/useAskShop";
import * as api from "@/lib/api";
import { ASK_UNCERTAIN } from "@/lib/askPrice";
import { useArtworkRights } from "@/store/artworkRights";
import { useExpress } from "@/store/express";
import { useExpressRequest } from "@/store/expressRequest";
import { PLACE, seedPreview } from "@/test/expressPreviewFixtures";
import { printerCard } from "@/test/whoPrintsFixtures";

// gridgo-api#530 review findings 1 and 9: the real body builder and the real
// request path under a fetch mock. One body and one key per send until
// GRIDGO answers for sure, however the client moves between steps.
const mockReplace = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ replace: mockReplace, push: jest.fn() }) }));
jest.mock("@/store/artworkRights", () => ({
  ...jest.requireActual("@/store/artworkRights"),
  artworkRightsPayload: async () => ({ documentId: "acceptable-use", version: 1, accepted: true }),
}));

const card = printerCard({ supplierId: "ask_1", name: "Bajada Copy Centre", askPrice: true, expressAvailable: false, selectable: false, catalogItemIds: [] });
global.requestAnimationFrame = ((fn: () => void) => {
  fn();
  return 0;
}) as never;

type Sent = { url: string; body: Record<string, unknown>; key: string | null };
let sent: Sent[] = [];
let answers: (() => Response | Promise<Response>)[] = [];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  mockReplace.mockReset();
  sent = [];
  answers = [];
  api.setToken("tok_test");
  jest.spyOn(global, "fetch").mockImplementation(async (input, init) => {
    const headers = new Headers(init?.headers);
    sent.push({ url: String(input), body: JSON.parse(String(init?.body ?? "{}")), key: headers.get("Idempotency-Key") });
    const next = answers.shift();
    if (!next) throw new Error("unexpected request");
    return next();
  });
  seedPreview();
  useExpress.setState({ step: "printer", shops: [], printerSort: "nearest" });
});

afterEach(() => jest.restoreAllMocks());

async function ask() {
  const { result } = await renderHook(() => useAskShop());
  await act(async () => {
    await result.current.ask(card);
  });
  return result;
}

it("sends the prepared files, the rights consent and the handover to ask-price, then opens the waiting screen", async () => {
  answers.push(() => json(201, { order: { id: "ord_ask" } }));
  await ask();
  expect(sent).toHaveLength(1);
  expect(sent[0].url).toMatch(/\/express\/ask-price$/);
  expect(sent[0].body).toMatchObject({
    supplierId: "ask_1",
    location: { lat: PLACE.lat, lng: PLACE.lng },
    fulfillmentMode: "pickup",
    productType: "documents",
    acceptFirst: true,
    looksRight: true,
    expressPickupPin: "on_my_way",
    artworkRights: { documentId: "acceptable-use", version: 1, accepted: true },
  });
  expect((sent[0].body.files as { fileId: string }[])[0].fileId).toBe("file_report");
  expect(sent[0].body).not.toHaveProperty("payment");
  expect(sent[0].body).not.toHaveProperty("catalogItemId");
  expect(sent[0].key).toBeTruthy();
  expect(mockReplace).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "ord_ask" } });
  expect(useExpress.getState().askSends).toEqual({});
});

// Review of gridgo-client#577, F1: the waiting map pins a shop under the
// Deliver minimum as the shop map did, on the Ask this shop path too.
it("remembers the Deliver minimum the map was read with", async () => {
  const read = { shops: [], sort: "nearby", expanded: false, expandedZones: [], expansionReason: null, fareBands: [], expressDeliveryMinimumMinor: 7550 };
  useExpress.setState({ printers: read as unknown as api.ExpressPrintersRead });
  answers.push(() => json(201, { order: { id: "ord_min" } }));
  await ask();
  expect(useExpressRequest.getState().requests.ord_min).toMatchObject({ deliveryMinimumMinor: 7550, cards: [card] });
});

it("retries an unconfirmed send with the very same body and key, even after going back to Preview", async () => {
  answers.push(() => json(503, { error: "unavailable" }));
  const first = await ask();
  expect(first.current.error).toBe(ASK_UNCERTAIN);
  expect(mockReplace).not.toHaveBeenCalled();
  // Back to Preview and onto the map again: the map's hook is a new one.
  useExpress.getState().goTo("preview");
  useExpress.getState().goTo("printer");
  answers.push(() => json(201, { order: { id: "ord_ask" } }));
  await ask();
  expect(sent).toHaveLength(2);
  expect(sent[1].key).toBe(sent[0].key);
  expect(sent[1].body).toEqual(sent[0].body);
  expect(mockReplace).toHaveBeenCalledTimes(1);
});

it("sends once when tapped twice, and does not move a client who left the map meanwhile", async () => {
  let release: (response: Response) => void = () => undefined;
  answers.push(() => new Promise<Response>((resolve) => (release = resolve)));
  const { result } = await renderHook(() => useAskShop());
  let firstTap: Promise<void> = Promise.resolve();
  await act(async () => {
    firstTap = result.current.ask(card);
    await result.current.ask(card);
  });
  useExpress.getState().goTo("preview");
  await act(async () => {
    release(json(201, { order: { id: "ord_ask" } }));
    await firstTap;
  });
  expect(sent).toHaveLength(1);
  expect(mockReplace).not.toHaveBeenCalled();
});

it("reads the map again when the pin went stale, and says so once it has", async () => {
  answers.push(() => json(409, { error: "express_ask_price_unavailable" }));
  const loadPrinters = jest.fn(async () => undefined);
  useExpress.setState({ loadPrinters, shopsError: null });
  const result = await ask();
  expect(loadPrinters).toHaveBeenCalledTimes(1);
  expect(mockReplace).not.toHaveBeenCalled();
  expect(result.current.error).toBe("That shop can't be asked right now. Pick another shop.");
  expect(useExpress.getState().askSends).toEqual({});
});

it("keeps an unconfirmed send's key when another shop is asked and refused in between", async () => {
  const other = { ...card, supplierId: "ask_2", name: "Matina Print Stop" };
  answers.push(() => json(503, { error: "unavailable" }));
  await ask();
  answers.push(() => json(409, { error: "file_not_ready" }));
  const { result } = await renderHook(() => useAskShop());
  await act(async () => {
    await result.current.ask(other);
  });
  answers.push(() => json(201, { order: { id: "ord_ask" } }));
  await ask();
  expect(sent.map((row) => row.body.supplierId)).toEqual(["ask_1", "ask_2", "ask_1"]);
  expect(sent[1].key).not.toBe(sent[0].key);
  expect(sent[2].key).toBe(sent[0].key);
  expect(sent[2].body).toEqual(sent[0].body);
});

it("lets a late answer from a closed Express flow touch nothing in the next one", async () => {
  const release: ((response: Response) => void)[] = [];
  const deferred = () => new Promise<Response>((resolve) => release.push(resolve));
  answers.push(deferred, deferred);
  const a = await renderHook(() => useAskShop());
  let tapA: Promise<void> = Promise.resolve();
  await act(async () => {
    tapA = a.result.current.ask(card);
  });
  // The client backs out of Express (the route resets it) and starts draft B on Printer.
  seedPreview();
  useExpress.setState({ step: "printer", shops: [], printerSort: "nearest" });
  useArtworkRights.getState().setAgreed("express", true);
  const b = await renderHook(() => useAskShop());
  let tapB: Promise<void> = Promise.resolve();
  await act(async () => {
    tapB = b.result.current.ask(card);
  });
  const bSends = useExpress.getState().askSends;
  await act(async () => {
    release[0](json(201, { order: { id: "ord_a" } }));
    await tapA;
  });
  expect(mockReplace).not.toHaveBeenCalled();
  expect(useExpress.getState().asking).toBe("ask_1");
  expect(useExpress.getState().leaving).toBe(false);
  expect(useExpress.getState().askSends).toBe(bSends);
  expect(useArtworkRights.getState().agreed.express).toBe(true);
  await act(async () => {
    release[1](json(201, { order: { id: "ord_b" } }));
    await tapB;
  });
  expect(mockReplace).toHaveBeenCalledTimes(1);
  expect(mockReplace).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "ord_b" } });
});

it("sends nothing more from the old map while it is replaced by the waiting screen", async () => {
  // Hold the frame that replaces the route: the map is still on screen and tappable.
  const frames: (() => void)[] = [];
  const raf = global.requestAnimationFrame;
  global.requestAnimationFrame = ((fn: () => void) => frames.push(fn)) as never;
  try {
    answers.push(() => json(201, { order: { id: "ord_ask" } }));
    await ask();
    expect(frames).toHaveLength(1);
    await ask();
    expect(sent).toHaveLength(1);
    expect(mockReplace).not.toHaveBeenCalled();
    frames[0]();
    expect(mockReplace).toHaveBeenCalledTimes(1);
  } finally {
    global.requestAnimationFrame = raf;
  }
});

it("never picks an Ask price shop on a reroute GRIDGO does not allow it on", async () => {
  useExpress.setState({ rerouteFor: { orderId: "order_1", requestId: "order_1" } });
  await ask();
  expect(sent).toHaveLength(0);
});
