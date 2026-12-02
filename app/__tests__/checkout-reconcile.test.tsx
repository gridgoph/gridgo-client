import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import CheckoutScreen from "@/app/checkout";
import * as api from "@/lib/api";
import { useSession } from "@/store/session";
import { useCheckoutPayment } from "@/store/checkoutPayment";
import { checkoutCart, CHECKOUT_SETTINGS, renderInSafeArea } from "@/test/checkoutFixtures";
import { agreeArtworkRights } from "@/test/legalGate";
import { holdVoucherCart } from "@/test/voucherPlaceHarness";

/**
 * The phone gave up on checkout at its 20 s deadline while GRIDGO went on and
 * placed the order. The client must land on that order, told calmly it was
 * placed — never "Cannot reach GRIDGO", which is how people ordered twice.
 */

const mockRouter = { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), back: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getSettings: jest.fn(), getCart: jest.fn(), listAddresses: jest.fn(), listOrders: jest.fn(), listVouchers: jest.fn(), checkoutCart: jest.fn(), recordFunnel: jest.fn() }));
jest.mock("@/hooks/usePaymentProof", () => ({ usePaymentProof: () => ({ state: { phase: "empty", fileId: null }, ocr: { status: "reading" }, pick: jest.fn(), reset: jest.fn() }) }));

it("opens the placed order when checkout timed out but GRIDGO placed it", async () => {
  const cart = checkoutCart();
  holdVoucherCart(api as unknown as Parameters<typeof holdVoucherCart>[0], cart);
  jest.mocked(api.getSettings).mockResolvedValue({ ...CHECKOUT_SETTINGS, cash: { enabled: true, limitMinor: 150000 } });
  jest.mocked(api.listOrders).mockResolvedValue([]);
  useSession.setState({ user: { id: "client", role: "client", email: "", name: "Client", accountType: "individual" } });
  useCheckoutPayment.setState({ cartId: cart.id, method: "cash" });
  agreeArtworkRights(`cart:${cart.id}`);
  const deadline = new Error("Cannot reach GRIDGO right now. Check your internet connection and try again.");
  deadline.name = "TimeoutError";
  jest.mocked(api.checkoutCart).mockRejectedValue(deadline);
  await renderInSafeArea(<CheckoutScreen />);
  await screen.findByText("Have ₱69.00 ready");
  // GRIDGO went on and placed it: the basket now names its order.
  jest.mocked(api.getCart).mockResolvedValue({ ...cart, state: "checked_out", checkedOutOrderId: "ord_late" });
  await fireEvent.press(screen.getByLabelText("Place this order"));

  await screen.findByText("Your order was placed.");
  expect(screen.queryByText(/Cannot reach GRIDGO/)).toBeNull();
  expect(screen.queryByText(/could not place your order/)).toBeNull();
  await waitFor(
    () =>
      expect(mockRouter.push).toHaveBeenCalledWith({
        pathname: "/order/receipt",
        params: expect.objectContaining({ orderId: "ord_late" }),
      }),
    { timeout: 3000 },
  );
});
