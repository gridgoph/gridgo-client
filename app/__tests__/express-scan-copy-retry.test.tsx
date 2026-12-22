import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { EXPRESS_RIGHTS_SCOPE, PayFooter } from "@/components/express/PayStep";
import * as api from "@/lib/api";
import { defaultPrint } from "@/lib/express";
import { setLiveOwner } from "@/lib/live";
import { discardScanCopyOrder, unheardScanCopyOrder } from "@/lib/scanCopyAttempt";
import { useArtworkRights } from "@/store/artworkRights";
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

async function show({ keep = false, owner = "client-a" } = {}) {
  jest.clearAllMocks();
  create.mockReset();
  setLiveOwner(owner);
  const left = unheardScanCopyOrder();
  if (left && !keep) discardScanCopyOrder(left);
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

const lost = async () => {
  await show();
  create.mockRejectedValueOnce(timeout());
  await tap();
  await screen.findByText("We could not confirm your order for ₱40.00.");
};
const sendAgain = () => screen.getByRole("button", { name: "Send that order again" });
const discard = () => screen.getByRole("button", { name: "Discard it and review the new one" });
const opened = (id: string) => waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id } }));
const later = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
const earlierOrder = [{ id: "ord_first", createdAt: "2026-12-23T00:00:00Z", payments: { initial: { proofFileId: "file_1" } } }] as never;

it("the first request never arrived: nothing goes out until the client sends that order again, unchanged", async () => {
  await lost();
  expect(screen.getByText(/3 sheets · receipt 1234567890123/)).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Place order/ })).toBeDisabled();
  await later();
  expect(create).toHaveBeenCalledTimes(1);
  create.mockResolvedValue({ order: { id: "ord_1" } as api.Order });
  await fireEvent.press(sendAgain());
  await opened("ord_1");
  expect(create).toHaveBeenCalledTimes(2);
  expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
});

it("it arrived but the reply was lost: the order is found and opened, with nothing sent", async () => {
  await show();
  jest.mocked(api.listOrders).mockResolvedValue(earlierOrder);
  create.mockRejectedValueOnce(timeout());
  await tap();
  await opened("ord_first");
  expect(create).toHaveBeenCalledTimes(1);
});

it.each<[string, () => void]>([
  ["another receipt", () => receipt("file_2")],
  ["another reference", () => useExpressPayment.setState({ reference: "9999999999999" })],
  ["fewer sheets", () => useExpress.setState({ paperOriginal: { size: "a4", sheets: 1, scheduledDate: null } })],
  ["the receipt cleared", () => useExpressPayment.setState({ reference: "" })],
  ["the rights withdrawn", () => useArtworkRights.getState().setAgreed(EXPRESS_RIGHTS_SCOPE, false)],
])("with %s the earlier order can't be sent, only discarded", async (_what, change) => {
  await lost();
  await act(async () => change());
  expect(sendAgain()).toBeDisabled();
  await fireEvent.press(sendAgain());
  expect(screen.getByRole("button", { name: /^Place order/ })).toBeDisabled();
  await later();
  expect(create).toHaveBeenCalledTimes(1);
  await fireEvent.press(discard());
  await waitFor(() => expect(screen.queryByTestId("unheard-scan-order")).toBeNull());
  expect(create).toHaveBeenCalledTimes(1);
});

it("a discarded order gives way to the new one: looked over again, with a key of its own", async () => {
  await lost();
  await act(async () => receipt("file_2"));
  await fireEvent.press(discard());
  await waitFor(() => expect(screen.queryByTestId("unheard-scan-order")).toBeNull());
  expect(screen.getByRole("button", { name: /^Place order/ })).toBeDisabled();
  await act(async () => useExpress.getState().setTicked(true));
  create.mockResolvedValue({ order: { id: "ord_2" } as api.Order });
  await tap();
  await opened("ord_2");
  expect(create.mock.calls[1][0].payment?.proofFileId).toBe("file_2");
  expect(create.mock.calls[1][1]).not.toBe(create.mock.calls[0][1]);
});

it("discarding opens the order if GRIDGO has it after all, and keeps it when GRIDGO can't be asked", async () => {
  await lost();
  await later();
  jest.mocked(api.listOrders).mockRejectedValueOnce(timeout());
  await fireEvent.press(discard());
  expect(await screen.findByText(/could not check for that order/)).toBeTruthy();
  jest.mocked(api.listOrders).mockResolvedValue(earlierOrder);
  await fireEvent.press(discard());
  await opened("ord_first");
  expect(create).toHaveBeenCalledTimes(1);
});

it("leaving the screen sends nothing, and the order is still asked about on the way back", async () => {
  await lost();
  await cleanup();
  useExpress.getState().reset();
  await later();
  expect(create).toHaveBeenCalledTimes(1);
  await show({ keep: true });
  expect(await screen.findByText("We could not confirm your order for ₱40.00.")).toBeTruthy();
  expect(create).not.toHaveBeenCalled();
});

it("an answer after the client left opens nothing", async () => {
  await lost();
  let answer: (value: { order: api.Order }) => void = () => undefined;
  create.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
  await fireEvent.press(sendAgain());
  await cleanup();
  useExpress.getState().reset();
  await act(async () => answer({ order: { id: "ord_1" } as api.Order }));
  await later();
  expect(mockReplace).not.toHaveBeenCalled();
});

it("another account never sees or sends it", async () => {
  await lost();
  await cleanup();
  await show({ keep: true, owner: "client-b" });
  expect(screen.queryByTestId("unheard-scan-order")).toBeNull();
  create.mockResolvedValue({ order: { id: "ord_b" } as api.Order });
  await tap();
  await opened("ord_b");
  expect(create).toHaveBeenCalledTimes(1);
});

it("a server error is not a refusal: the order stays unknown", async () => {
  await lost();
  create.mockRejectedValueOnce(new api.ApiError(500, { error: "internal" }));
  await fireEvent.press(sendAgain());
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(sendAgain()).toBeEnabled());
  expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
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
