import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react-native";

import CheckoutScreen from "@/app/checkout";
import * as api from "@/lib/api";
import { setLiveOwner } from "@/lib/live";
import { reviewedBasket } from "@/lib/totalChanged";
import { useApproval } from "@/store/approval";
import { useCart } from "@/store/cart";
import { useCheckoutPayment } from "@/store/checkoutPayment";
import { useNewTotals } from "@/store/newTotals";
import { useSession } from "@/store/session";
import { checkoutCart, checkoutLine, CHECKOUT_SETTINGS, renderInSafeArea } from "@/test/checkoutFixtures";
import { agreeArtworkRights } from "@/test/legalGate";
import { holdVoucherCart } from "@/test/voucherPlaceHarness";

/** Nothing slow stands between the last price read and the order, and a late answer belongs to its own basket (money review). */

const mockRouter = { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), back: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getSettings: jest.fn(), getCart: jest.fn(), listAddresses: jest.fn(), listOrders: jest.fn(), listVouchers: jest.fn(), checkoutCart: jest.fn(), recordFunnel: jest.fn() }));
let mockStored: (fileId: string) => void;
jest.mock("@/lib/signatureUpload", () => ({ uploadSignature: jest.fn(() => new Promise((resolve) => { mockStored = resolve; })) }));
jest.mock("@/hooks/usePaymentProof", () => ({
  usePaymentProof: () => ({
    state: { phase: "stored", fileName: "receipt.jpg", fileId: "file_proof", localUri: null, progress: 1, error: null },
    ocr: { status: "idle", reference: null }, pick: jest.fn(), reset: jest.fn(),
  }),
}));

const SCOPE = "cart:cart_1";
const SIGNATURE = { width: 300, height: 180, strokes: [[{ x: 10, y: 100 }, { x: 200, y: 40 }]] };
const DRAWN = checkoutCart({ lines: [checkoutLine({ approvalMethod: "drawn" })] });
const dearer = (cart: api.Cart): api.Cart => ({
  ...cart,
  clientQuote: { ...cart.clientQuote!, clientItemSubtotalMinor: cart.clientQuote!.clientItemSubtotalMinor! + 2000, totalMinor: cart.clientQuote!.totalMinor! + 2000, downpaymentMinor: cart.clientQuote!.downpaymentMinor! + 2000 },
});

async function show(cart: api.Cart) {
  jest.clearAllMocks();
  setLiveOwner("client-a");
  holdVoucherCart(api as unknown as Parameters<typeof holdVoucherCart>[0], cart);
  jest.mocked(api.getSettings).mockResolvedValue(CHECKOUT_SETTINGS);
  jest.mocked(api.listOrders).mockResolvedValue([]);
  jest.mocked(api.checkoutCart).mockReset().mockResolvedValue({ order: { id: "ord_1" }, invoice: { id: "inv_1" } } as never);
  useSession.setState({ user: { id: "client", role: "client", email: "", name: "Client", accountType: "individual" } });
  useNewTotals.getState().reset();
  useApproval.setState({ drafts: {}, samplePhotos: {}, uploaded: {} });
  useApproval.getState().sign(SCOPE, reviewedBasket(cart, {}), SIGNATURE);
  useCheckoutPayment.setState({ cartId: cart.id, method: "qr_manual", reference: "1234567890123" });
  agreeArtworkRights(SCOPE);
  await renderInSafeArea(<CheckoutScreen />);
  await screen.findByText("Your order");
}
const place = async () => fireEvent.press(await screen.findByLabelText("Place this order"));
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });

afterEach(async () => {
  jest.useRealTimers();
  await cleanup();
});

it("sees a price that moved while the signature was uploading", async () => {
  await show(DRAWN);
  await place();
  await waitFor(() => expect(mockStored).toBeDefined());
  await settle();
  jest.mocked(api.getCart).mockResolvedValue(dearer(DRAWN));
  await act(async () => mockStored("file_signature"));
  expect(await screen.findByText(/Your total changed from ₱69\.00 to ₱89\.00/)).toBeTruthy();
  expect(api.checkoutCart).not.toHaveBeenCalled();
  expect(jest.mocked(api.getCart)).toHaveBeenLastCalledWith("cart_1", { fresh: true });
});

it.each([
  ["the reference was corrected", () => useCheckoutPayment.setState({ reference: "9999999999999" })],
  ["the screenshot was removed", () => useCheckoutPayment.setState({ proof: { ...useCheckoutPayment.getState().proof, fileId: null, phase: "empty" } as never })],
  ["the approval was withdrawn", () => useApproval.getState().withdraw(SCOPE)],
])("sends nothing when %s during the last price read", async (_what, change) => {
  await show(DRAWN);
  useCheckoutPayment.setState({ proof: { ...useCheckoutPayment.getState().proof, fileId: "file_proof", phase: "stored" } as never });
  await place();
  await waitFor(() => expect(mockStored).toBeDefined());
  await settle();
  let answer: (cart: api.Cart) => void = () => undefined;
  jest.mocked(api.getCart).mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
  await act(async () => mockStored("file_signature"));
  await settle();
  expect(screen.getByLabelText("Payment reference").props.editable).toBe(false);
  await act(async () => change());
  await act(async () => answer(DRAWN));
  await settle();
  expect(api.checkoutCart).not.toHaveBeenCalled();
  expect(screen.getByText(/changed while it was being sent/)).toBeTruthy();
});

it("sends the approved amounts, and GRIDGO refusing them asks for the new total to be approved", async () => {
  await show(DRAWN);
  jest.mocked(api.checkoutCart).mockImplementationOnce(async () => {
    jest.mocked(api.getCart).mockResolvedValue(dearer(DRAWN));
    throw new api.ApiError(409, { error: "checkout_total_changed" });
  });
  await place();
  await waitFor(() => expect(mockStored).toBeDefined());
  await settle();
  await act(async () => mockStored("file_signature"));
  expect(await screen.findByText(/Your total changed from ₱69\.00 to ₱89\.00/)).toBeTruthy();
  const quote = DRAWN.clientQuote!;
  expect(jest.mocked(api.checkoutCart).mock.calls[0][7]).toEqual({ expectedTotalMinor: quote.totalMinor, expectedDueNowMinor: quote.downpaymentMinor });
  expect(useApproval.getState().drafts[SCOPE]?.signature ?? null).toBeNull();
  await place();
  await settle();
  expect(api.checkoutCart).toHaveBeenCalledTimes(1);
});

it("sends nothing when the approval went, or the account changed, during the upload", async () => {
  await show(DRAWN);
  await place();
  await settle();
  await act(async () => useApproval.getState().withdraw(SCOPE));
  await act(async () => mockStored("file_signature"));
  await settle();
  expect(api.checkoutCart).not.toHaveBeenCalled();
  await cleanup();

  await show(DRAWN);
  await place();
  await settle();
  setLiveOwner("client-b");
  await act(async () => mockStored("file_signature"));
  await settle();
  expect(api.checkoutCart).not.toHaveBeenCalled();
});

describe("a lost reply", () => {
  const PLAIN = checkoutCart();
  async function lost() {
    await show(PLAIN);
    const late = new Error("Cannot reach GRIDGO right now.");
    late.name = "TimeoutError";
    jest.mocked(api.checkoutCart).mockImplementation(async () => {
      jest.mocked(api.getCart).mockResolvedValue({ ...PLAIN, state: "checked_out", checkedOutOrderId: "ord_late" });
      throw late;
    });
    jest.useFakeTimers();
    await fireEvent.press(screen.getByLabelText("Place this order"));
    await act(async () => { await jest.advanceTimersByTimeAsync(10); });
    expect(screen.getByText("Your order was placed.")).toBeTruthy();
  }

  it("leaves a basket the client switched to alone", async () => {
    await lost();
    const other = checkoutCart({ id: "cart_2" });
    await act(async () => useCart.setState({ cartId: "cart_2", cart: other }));
    useCheckoutPayment.setState({ cartId: "cart_2", reference: "9999999999999" });
    await act(async () => { await jest.advanceTimersByTimeAsync(2_000); });
    expect(useCart.getState().cartId).toBe("cart_2");
    expect(useCheckoutPayment.getState().reference).toBe("9999999999999");
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("leaves another account alone", async () => {
    await lost();
    await act(async () => { setLiveOwner("client-b"); await jest.advanceTimersByTimeAsync(2_000); });
    expect(useCheckoutPayment.getState().reference).toBe("1234567890123");
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("never takes an unrelated recent order for this one", async () => {
    await show(PLAIN);
    jest.mocked(api.checkoutCart).mockImplementation(async () => {
      jest.mocked(api.getCart).mockRejectedValue(new api.ApiError(404, { error: "cart_not_found" }));
      throw new api.ApiError(504, null);
    });
    jest.mocked(api.listOrders).mockResolvedValue([{ id: "ord_other", createdAt: new Date(Date.now() - 50_000).toISOString(), payments: { initial: { proofFileId: "file_else" } } }] as never);
    await fireEvent.press(screen.getByLabelText("Place this order"));
    expect(await screen.findByText(/GRIDGO has not confirmed this order yet/)).toBeTruthy();
    expect(screen.queryByText("Your order was placed.")).toBeNull();
  });
});
