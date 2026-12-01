import { act, fireEvent, screen } from "@testing-library/react-native";
import CheckoutScreen from "@/app/checkout";
import * as api from "@/lib/api";
import { useCart } from "@/store/cart";
import { useSession } from "@/store/session";
import { useCheckoutPayment } from "@/store/checkoutPayment";
import { checkoutCart, CHECKOUT_SETTINGS, renderInSafeArea } from "@/test/checkoutFixtures";
import { agreeArtworkRights } from "@/test/legalGate";
import { holdVoucherCart } from "@/test/voucherPlaceHarness";

/**
 * Home, still mounted under checkout, re-reads the basket while Place order
 * waits. GRIDGO has already checked it out, so the cart store lets it go. The
 * client is placing an order, and must not be told there is nothing to print.
 */

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), back: jest.fn() }),
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getSettings: jest.fn(), getCart: jest.fn(), listAddresses: jest.fn(), listOrders: jest.fn(), listVouchers: jest.fn(), checkoutCart: jest.fn(), recordFunnel: jest.fn() }));
jest.mock("@/hooks/usePaymentProof", () => ({ usePaymentProof: () => ({ state: { phase: "empty", fileId: null }, ocr: { status: "reading" }, pick: jest.fn(), reset: jest.fn() }) }));

it("keeps saying the order is being placed when a refresh drops the checked-out basket", async () => {
  const cart = checkoutCart();
  holdVoucherCart(api as unknown as Parameters<typeof holdVoucherCart>[0], cart);
  jest.mocked(api.getSettings).mockResolvedValue({ ...CHECKOUT_SETTINGS, cash: { enabled: true, limitMinor: 150000 } });
  jest.mocked(api.listOrders).mockResolvedValue([]);
  useSession.setState({ user: { id: "client", role: "client", email: "", name: "Client", accountType: "individual" } });
  useCheckoutPayment.setState({ cartId: cart.id, method: "cash" });
  agreeArtworkRights(`cart:${cart.id}`);
  // GRIDGO is still answering.
  jest.mocked(api.checkoutCart).mockReturnValue(new Promise(() => {}));
  await renderInSafeArea(<CheckoutScreen />);
  await screen.findByText("Have ₱69.00 ready");
  await fireEvent.press(screen.getByLabelText("Place this order"));
  // Another screen's read found the basket checked out.
  await act(async () => {
    useCart.setState({ cartId: null, cart: null });
  });

  expect(await screen.findByText("Placing your order…")).toBeTruthy();
  expect(screen.queryByText("Nothing to print yet")).toBeNull();
});
