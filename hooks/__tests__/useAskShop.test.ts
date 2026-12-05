import { act, renderHook } from "@testing-library/react-native";

import { useAskShop } from "@/hooks/useAskShop";
import { ApiError } from "@/lib/api";
import { useExpress } from "@/store/express";
import { printerCard } from "@/test/whoPrintsFixtures";

// gridgo-api#530: "Ask this shop" sends the prepared files, and a stale pin reads the map again.
const mockReplace = jest.fn();
const mockAsk = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ replace: mockReplace, push: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  askExpressPrice: (...args: unknown[]) => mockAsk(...args),
}));
jest.mock("@/store/artworkRights", () => ({
  ...jest.requireActual("@/store/artworkRights"),
  artworkRightsPayload: async () => ({ documentId: "acceptable-use" }),
}));
const BODY = {
  supplierId: "ask_1",
  location: { lat: 7.06, lng: 125.6 },
  fulfillmentMode: "pickup",
  productType: "documents",
  files: [{ fileId: "file_1", copies: 1, paper: "a4", sides: "one", layout: "fit_to_paper", acceptedWarnings: [], previewKey: "k1" }],
  acceptFirst: true,
  looksRight: true,
  sort: "nearest",
};
jest.mock("@/store/express", () => ({
  ...jest.requireActual("@/store/express"),
  askPriceBody: () => BODY,
}));

const card = printerCard({ supplierId: "ask_1", name: "Bajada Copy Centre", askPrice: true, expressAvailable: false, selectable: false, catalogItemIds: [] });
global.requestAnimationFrame = ((fn: () => void) => {
  fn();
  return 0;
}) as never;

beforeEach(() => {
  mockReplace.mockReset();
  mockAsk.mockReset();
});

it("sends the prepared files with an idempotency key and opens the waiting screen", async () => {
  mockAsk.mockResolvedValue({ order: { id: "ord_ask" } });
  const { result } = await renderHook(() => useAskShop());
  await act(async () => {
    await result.current.ask(card);
  });
  const [body, key] = mockAsk.mock.calls[0];
  expect(body).toMatchObject({ ...BODY, artworkRights: { documentId: "acceptable-use" } });
  expect(typeof key).toBe("string");
  expect(mockReplace).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "ord_ask" } });
});

it("reads the map again when the pin went stale, and keeps the client on it", async () => {
  mockAsk.mockRejectedValue(new ApiError(409, { error: "express_ask_price_unavailable" }));
  const loadPrinters = jest.fn(async () => undefined);
  useExpress.setState({ loadPrinters });
  const { result } = await renderHook(() => useAskShop());
  await act(async () => {
    await result.current.ask(card);
  });
  expect(loadPrinters).toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();
  expect(result.current.error).toBe("That shop can't be asked right now. The map is up to date again.");
});
