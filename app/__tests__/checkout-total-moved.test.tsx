import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react-native";

import CheckoutScreen from "@/app/checkout";
import * as api from "@/lib/api";
import { useApproval } from "@/store/approval";
import { useCart } from "@/store/cart";
import { useCheckoutPayment } from "@/store/checkoutPayment";
import { useNewTotals } from "@/store/newTotals";
import { useSession } from "@/store/session";
import { useSupportChatStore } from "@/store/supportChat";
import { voucherCart } from "@/test/checkoutVoucherHarness";
import { checkoutCart, checkoutLine, CHECKOUT_SETTINGS, renderInSafeArea } from "@/test/checkoutFixtures";
import { agreeArtworkRights } from "@/test/legalGate";
import { withMemberPerk } from "@/test/membershipFixtures";
import { multiCart } from "@/test/multiShopFixtures";
import { voucher, withVoucher } from "@/test/voucherFixtures";
import { holdVoucherCart } from "@/test/voucherPlaceHarness";

/** Nobody is charged a total they did not see and approve (device check, 23 Dec 2026). */

const mockRouter = { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), back: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getSettings: jest.fn(), getCart: jest.fn(), listAddresses: jest.fn(), listOrders: jest.fn(), listVouchers: jest.fn(), checkoutCart: jest.fn(), recordFunnel: jest.fn(), openSupportChatThread: jest.fn() }));
let mockFileId = "file_proof";
jest.mock("@/hooks/usePaymentProof", () => ({
  usePaymentProof: () => ({
    state: { phase: "stored", fileName: "receipt.jpg", fileId: mockFileId, localUri: "file://receipt.jpg", progress: 1, error: null },
    ocr: { status: "idle", reference: null },
    pick: jest.fn(),
    reset: jest.fn(),
  }),
}));

/** The same basket and version after a shop's price moved it by `byMinor`. */
function moved(cart: api.Cart, byMinor: number): api.Cart {
  const quote = cart.clientQuote!;
  return {
    ...cart,
    clientQuote: {
      ...quote,
      clientItemSubtotalMinor: quote.clientItemSubtotalMinor! + byMinor,
      totalMinor: quote.totalMinor! + byMinor,
      downpaymentMinor: quote.downpaymentMinor! + byMinor,
    },
  };
}

async function show(cart: api.Cart, { cash = false } = {}) {
  jest.clearAllMocks();
  mockFileId = "file_proof";
  holdVoucherCart(api as unknown as Parameters<typeof holdVoucherCart>[0], cart);
  jest.mocked(api.getSettings).mockResolvedValue({ ...CHECKOUT_SETTINGS, ...(cash ? { cash: { enabled: true, limitMinor: 150000 } } : {}) });
  jest.mocked(api.listOrders).mockResolvedValue([]);
  jest.mocked(api.checkoutCart).mockReset().mockResolvedValue({ order: { id: "ord_1" }, invoice: { id: "inv_1" } } as never);
  useSession.setState({ user: { id: "client", role: "client", email: "", name: "Client", accountType: "individual" } });
  useNewTotals.getState().reset();
  useApproval.setState({ drafts: {}, samplePhotos: {}, uploaded: {} });
  useCheckoutPayment.setState({ cartId: cart.id, method: cash ? "cash" : "qr_manual", reference: "1234567890123" });
  agreeArtworkRights(`cart:${cart.id}`);
  await renderInSafeArea(<CheckoutScreen />);
  await screen.findByText("Your order");
}
/** The button's own handler, so both taps land before anything settles. */
function fireEventSync(node: { props: Record<string, unknown> }) {
  (node.props.onClick as (event: object) => void)({ stopPropagation: () => undefined, preventDefault: () => undefined, nativeEvent: {} });
}
const press = async (label: string) => fireEvent.press(await screen.findByLabelText(label));
const APPROVED = () => checkoutCart({ lines: [checkoutLine({ approvalMethod: "one_tap" })] });
const approve = () => fireEvent.press(screen.getByRole("checkbox", { name: "I approve this order" }));

afterEach(async () => {
  await cleanup();
});

it("price up, no voucher: places nothing, clears the approval and refuses the old receipt until it is settled", async () => {
  const cart = APPROVED();
  await show(cart);
  await approve();
  jest.mocked(api.getCart).mockResolvedValue(moved(cart, 4350));
  await press("Place this order");

  expect(await screen.findByText(/Your total changed from ₱69\.00 to ₱112\.50\. Your order was not placed\./)).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: "I approve this order", checked: false })).toBeTruthy();
  expect(screen.getByText("Your receipt is for ₱69.00. ₱112.50 is now due, so ₱43.50 is still to pay.")).toBeTruthy();
  // Approving the new total is not enough: the receipt is still for the old one.
  await approve();
  await press("Place this order");
  expect(api.checkoutCart).not.toHaveBeenCalled();

  jest.mocked(api.openSupportChatThread).mockResolvedValue({ thread: { id: "sct_1" } } as never);
  await fireEvent.press(screen.getByText("I have already paid"));
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledTimes(1));
  expect(useSupportChatStore.getState().opener).toBe(
    "I paid ₱69.00 for the order in my basket, and the amount is now ₱112.50. My payment reference is 1234567890123. How do I settle the difference?",
  );
  expect(JSON.stringify(mockRouter.push.mock.calls)).not.toContain("1234567890123");
  expect(useCart.getState().cart?.id).toBe(cart.id);
});

it("price up: a receipt for the new total and a new approval place the order once", async () => {
  const cart = APPROVED();
  await show(cart);
  await approve();
  const dearer = moved(cart, 1000);
  jest.mocked(api.getCart).mockResolvedValue(dearer);
  await press("Place this order");
  await screen.findByText(/Your order was not placed/);
  mockFileId = "file_new";
  await approve();
  await waitFor(() => expect(screen.queryByText("I have already paid")).toBeNull());
  // Two taps, one order.
  const place = screen.getByLabelText("Place this order");
  await act(async () => { fireEventSync(place); fireEventSync(place); });
  await waitFor(() => expect(api.checkoutCart).toHaveBeenCalledTimes(1));
  expect(jest.mocked(api.checkoutCart).mock.calls[0][1]).toEqual({ reference: "1234567890123", proofFileId: "file_new" });
});

it("price down: asks for a new approval, then takes the same receipt", async () => {
  const cart = APPROVED();
  await show(cart);
  await approve();
  jest.mocked(api.getCart).mockResolvedValue(moved(cart, -900));
  await press("Place this order");
  await screen.findByText(/Your total changed from ₱69\.00 to ₱60\.00/);
  expect(screen.getByText(/more than the ₱60\.00 now due\. You can use it for this order\. GRIDGO checks the extra\./)).toBeTruthy();
  // Place order is not offered until the new total is approved.
  expect(screen.queryByLabelText("Place this order")).toBeNull();
  expect(api.checkoutCart).not.toHaveBeenCalled();
  await approve();
  await press("Place this order");
  await waitFor(() => expect(api.checkoutCart).toHaveBeenCalledTimes(1));
});

it.each([
  ["several shops", () => multiCart(2), false],
  ["cash", () => checkoutCart(), true],
] as [string, () => api.Cart, boolean][])("%s: a basket with no approval asks to agree to the new total first", async (_name, build, cash) => {
  const cart = build();
  await show(cart, { cash });
  jest.mocked(api.getCart).mockResolvedValue(moved(cart, -500));
  await press("Place this order");
  const agree = await screen.findByRole("checkbox", { name: /^I agree to the new total of ₱/ });
  // A second change in the background does not drop the question.
  await act(async () => useCart.getState().adopt(moved(cart, -700)));
  jest.mocked(api.getCart).mockResolvedValue(moved(cart, -700));
  // The warning names the total on screen, not the first change's (A-37).
  const total = (byMinor: number) => api.formatPhp(cart.clientQuote!.totalMinor! + byMinor).replace(/[.]/g, "\\.");
  expect(screen.getByText(new RegExp(`changed from ${total(0)} to ${total(-700)}\\.`))).toBeTruthy();
  expect(screen.queryByText(new RegExp(`to ${total(-500)}\\.`))).toBeNull();
  // Tapping again places nothing, and says where the box is.
  await press("Place this order");
  expect(api.checkoutCart).not.toHaveBeenCalled();
  expect(screen.getByText("Agree to the new total at the end of this page.")).toBeTruthy();
  expect(agree).toBeTruthy();
  await fireEvent.press(screen.getByRole("checkbox", { name: /^I agree to the new total of ₱/ }));
  await press("Place this order");
  await waitFor(() => expect(api.checkoutCart).toHaveBeenCalledTimes(1));
});

it("places nothing when the basket can't be read, and says so", async () => {
  await show(checkoutCart());
  jest.mocked(api.getCart).mockRejectedValue(new Error("offline"));
  await press("Place this order");
  expect(await screen.findByText(/confirm the total/)).toBeTruthy();
  expect(api.checkoutCart).not.toHaveBeenCalled();
});

it("stops when delivery and printing moved but the total did not", async () => {
  const cart = checkoutCart();
  await show(cart);
  const quote = cart.clientQuote!;
  jest.mocked(api.getCart).mockResolvedValue({
    ...cart,
    clientQuote: { ...quote, clientItemSubtotalMinor: quote.clientItemSubtotalMinor! + 100, deliveryFeeMinor: quote.deliveryFeeMinor! - 100 },
  });
  await press("Place this order");
  expect(await screen.findByText(/Your total changed\. Check the amount/)).toBeTruthy();
  expect(api.checkoutCart).not.toHaveBeenCalled();
});

it("stops when a voucher saving is gone", async () => {
  await show(withVoucher(voucherCart(), voucher({ expiresAt: "2099-01-01T00:00:00Z" })));
  jest.mocked(api.getCart).mockResolvedValue(voucherCart());
  await press("Place this order");
  expect(await screen.findByText(/Your total changed from ₱54\.00 to ₱69\.00/)).toBeTruthy();
  expect(api.checkoutCart).not.toHaveBeenCalled();
});

it("stops when a member perk is gone, in the perk's own words", async () => {
  await show(withMemberPerk(voucherCart()));
  jest.mocked(api.getCart).mockResolvedValue(withMemberPerk(voucherCart(), 0));
  await press("Place this order");
  expect(await screen.findByText(/member perk can no longer be used on this order/)).toBeTruthy();
  expect(api.checkoutCart).not.toHaveBeenCalled();
});

it("still reaches checkout when the basket is already an order, so a retry finds it", async () => {
  const cart = checkoutCart();
  await show(cart);
  jest.mocked(api.getCart).mockResolvedValue({ ...cart, state: "checked_out", clientQuote: null, checkedOutOrderId: "ord_1" });
  await press("Place this order");
  await waitFor(() => expect(api.checkoutCart).toHaveBeenCalledTimes(1));
});
