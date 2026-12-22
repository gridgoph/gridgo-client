import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { EXPRESS_RIGHTS_SCOPE, PayFooter } from "@/components/express/PayStep";
import * as api from "@/lib/api";
import { defaultPrint } from "@/lib/express";
import { setLiveOwner } from "@/lib/live";
import { placeScanCopyOrder } from "@/lib/scanCopyAttempt";
import { useExpressPayment } from "@/store/checkoutPayment";
import { expressFlow, useExpress } from "@/store/express";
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
  create.mockReset();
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

afterEach(cleanup);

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

const lost = async () => {
  await show();
  create.mockRejectedValueOnce(timeout());
  await tap();
  await screen.findByText(/has not confirmed this order yet/);
};

it("settles the earlier order before one with another receipt goes out", async () => {
  await lost();
  create.mockResolvedValue({ order: { id: "ord_first" } as api.Order });
  await waitFor(() => { receipt("file_2"); });
  await tap();
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id: "ord_first" } }));
  expect(create).toHaveBeenCalledTimes(2);
  expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
});

it("empty order lists settle nothing: the other receipt waits until the earlier order is refused", async () => {
  await lost();
  create.mockRejectedValueOnce(timeout()).mockRejectedValueOnce(new api.ApiError(409, { error: "scan_copy_price_changed" })).mockResolvedValue({ order: { id: "ord_2" } as api.Order });
  await waitFor(() => { receipt("file_2"); });
  await tap();
  await screen.findByText(/has not confirmed this order yet/);
  expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
  await tap();
  await waitFor(() => expect(create).toHaveBeenCalledTimes(4));
  expect(create.mock.calls[2]).toEqual(create.mock.calls[0]);
  expect(create.mock.calls[3][0].payment?.proofFileId).toBe("file_2");
  expect(create.mock.calls[3][1]).not.toBe(create.mock.calls[0][1]);
});

it("an edit with the same receipt goes out as changed, and opens the earlier order if GRIDGO has it", async () => {
  await lost();
  create.mockRejectedValue(new api.ApiError(409, { error: "file_already_attached" }));
  jest.mocked(api.listOrders).mockResolvedValue([{ id: "ord_first", createdAt: "2026-12-23T00:00:00Z", payments: { initial: { proofFileId: "file_1" } } }] as never);
  await waitFor(() => { useExpressPayment.setState({ reference: "9999999999999" }); });
  await tap();
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id: "ord_first" } }));
  expect(create.mock.calls[1][0].payment?.reference).toBe("9999999999999");
  expect(create).toHaveBeenCalledTimes(2);
});

it("asks for the earlier order again when the form wants a receipt", async () => {
  await lost();
  create.mockResolvedValue({ order: { id: "ord_slow" } as api.Order });
  await waitFor(() => { useExpressPayment.setState({ reference: "" }); });
  await tap();
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id: "ord_slow" } }));
  expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
});

it.each(["finished", "pending"])("an abandoned edit is never sent, with another order %s meanwhile", async (other) => {
  await lost();
  let refuse: (error: Error) => void = () => undefined;
  create.mockImplementationOnce(() => new Promise((_resolve, reject) => { refuse = reject; }));
  await waitFor(() => { receipt("file_2"); });
  await tap();
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  // The client leaves and orders something else on the same account.
  useExpress.getState().reset();
  const flow = expressFlow();
  const next = { ...create.mock.calls[0][0], note: "other", payment: { method: "qr_manual" as const, reference: "555", proofFileId: "file_3" } };
  let done: (value: { order: api.Order }) => void = () => undefined;
  create.mockImplementationOnce(() => new Promise((resolve) => { done = resolve; }));
  const placing = placeScanCopyOrder(next, flow, () => true);
  if (other === "finished") { done({ order: { id: "ord_3" } as api.Order }); await placing; }
  await act(async () => refuse(new api.ApiError(409, { error: "scan_copy_price_changed" })));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
  expect(create).toHaveBeenCalledTimes(3);
  if (other === "pending") { done({ order: { id: "ord_3" } as api.Order }); expect(await placing).toBe("ord_3"); }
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
