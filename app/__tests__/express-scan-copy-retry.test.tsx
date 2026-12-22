import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { EXPRESS_RIGHTS_SCOPE, PayFooter } from "@/components/express/PayStep";
import * as api from "@/lib/api";
import { defaultPrint } from "@/lib/express";
import { setLiveOwner } from "@/lib/live";
import { useExpressPayment } from "@/store/checkoutPayment";
import { useExpress } from "@/store/express";
import { agreeArtworkRights } from "@/test/legalGate";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

/** A Scan and copy order whose answer was lost is asked for again, never ordered twice (money review). */

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: mockReplace }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  listExpressShops: jest.fn(async () => []),
  getSettings: jest.fn(async () => ({})),
  listOrders: jest.fn(),
  createScanCopyOrder: jest.fn(),
}));
let mockAgreed = 0;
jest.mock("@/store/artworkRights", () => ({
  ...jest.requireActual("@/store/artworkRights"),
  artworkRightsPayload: jest.fn(async () => ({ accepted: true, at: ++mockAgreed })),
}));

const create = jest.mocked(api.createScanCopyOrder);
const timeout = () => Object.assign(new Error("late"), { name: "TimeoutError" });
const receipt = (fileId: string) => useExpressPayment.setState({
  reference: "1234567890123",
  proof: { phase: "stored", fileName: "r.jpg", fileId, localUri: null, progress: 1, error: null },
});

async function show() {
  jest.clearAllMocks();
  setLiveOwner("client-a");
  jest.mocked(api.listOrders).mockResolvedValue([]);
  useExpress.getState().reset();
  const quote = { totalMinor: 4000, downpaymentMinor: 4000 } as unknown as api.ExpressQuote;
  useExpress.setState({
    step: "pay", files: [], prints: [defaultPrint(WHO_PRINTS_FILE)],
    paperOriginal: { size: "a4", sheets: 3, scheduledDate: null },
    place: { lat: 7.07, lng: 125.61, label: "My location", addressId: null },
    fulfilment: "pickup", supplierId: "shop_1", chosenShop: { ...printerCard(), supplierId: "shop_1", quote } as never,
  });
  useExpress.getState().setTicked(true);
  receipt("file_1");
  agreeArtworkRights(EXPRESS_RIGHTS_SCOPE);
  await renderScreen(<PayFooter />);
}
const tap = async () => fireEvent.press(await screen.findByRole("button", { name: /^Place order/ }));

afterEach(async () => { jest.useRealTimers(); await cleanup(); });

it("sends the same key and body again after a lost answer, and opens the order that made", async () => {
  await show();
  create.mockRejectedValueOnce(timeout()).mockResolvedValue({ order: { id: "ord_1" } as api.Order });
  await tap();
  expect(await screen.findByText(/GRIDGO has not confirmed this order yet/)).toBeTruthy();
  await tap();
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id: "ord_1" } }));
});

it("finds the earlier order by its receipt before a changed one goes out", async () => {
  await show();
  create.mockRejectedValue(timeout());
  await tap();
  await screen.findByText(/has not confirmed this order yet/);
  jest.mocked(api.listOrders).mockResolvedValue([{ id: "ord_first", createdAt: "2026-12-23T00:00:00Z", payments: { initial: { proofFileId: "file_1" } } }] as never);
  await waitFor(() => { receipt("file_2"); });
  await tap();
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id: "ord_first" } }));
  expect(create).toHaveBeenCalledTimes(1);
});

it("keeps looking when the form asks for a receipt again, because GRIDGO may still be saving the order", async () => {
  await show();
  create.mockRejectedValue(timeout());
  await tap();
  await screen.findByText(/has not confirmed this order yet/);
  await waitFor(() => { useExpressPayment.setState({ reference: "" }); });
  jest.useFakeTimers();
  await tap();
  await act(async () => { await jest.advanceTimersByTimeAsync(1_000); });
  expect(screen.getByText(/Checking whether your order went through/)).toBeTruthy();
  jest.mocked(api.listOrders).mockResolvedValue([{ id: "ord_slow", createdAt: "2026-12-23T00:00:00Z", payments: { initial: { proofFileId: "file_1" } } }] as never);
  await act(async () => { await jest.advanceTimersByTimeAsync(3_000); });
  expect(mockReplace).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id: "ord_slow" } });
  expect(create).toHaveBeenCalledTimes(1);
});

it("a server error is not a refusal: the same request goes out again", async () => {
  await show();
  create.mockRejectedValueOnce(timeout()).mockRejectedValueOnce(new api.ApiError(500, { error: "internal" })).mockResolvedValue({ order: { id: "ord_1" } as api.Order });
  await tap();
  await screen.findByText(/has not confirmed this order yet/);
  await tap();
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  await screen.findByText(/has not confirmed this order yet/);
  await tap();
  await waitFor(() => expect(create).toHaveBeenCalledTimes(3));
  expect(create.mock.calls[2]).toEqual(create.mock.calls[0]);
});

it("a refusal ends the try: the next one is a new request", async () => {
  await show();
  create.mockRejectedValueOnce(new api.ApiError(400, { error: "invalid_payment" })).mockResolvedValue({ order: { id: "ord_2" } as api.Order });
  await tap();
  await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByRole("button", { name: /^Place order/ })).toBeEnabled());
  await tap();
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  expect(create.mock.calls[1][1]).not.toBe(create.mock.calls[0][1]);
});
