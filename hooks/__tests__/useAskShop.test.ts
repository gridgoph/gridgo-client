import { act, renderHook } from "@testing-library/react-native";

import { useAskShop } from "@/hooks/useAskShop";
import * as api from "@/lib/api";
import { ASK_UNCERTAIN } from "@/lib/askPrice";
import { useExpress } from "@/store/express";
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
  expect(useExpress.getState().askSend).toBeNull();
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
  expect(result.current.error).toBe("That shop can't be asked right now. The map is up to date again.");
  expect(useExpress.getState().askSend).toBeNull();
});

it("never picks an Ask price shop on a reroute GRIDGO does not allow it on", async () => {
  useExpress.setState({ rerouteFor: { orderId: "order_1", requestId: "order_1" } });
  await ask();
  expect(sent).toHaveLength(0);
});
