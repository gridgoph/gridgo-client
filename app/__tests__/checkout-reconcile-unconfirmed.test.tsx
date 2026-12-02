import { fireEvent, screen } from "@testing-library/react-native";
import CheckoutScreen from "@/app/checkout";
import * as api from "@/lib/api";
import { useSession } from "@/store/session";
import { useCheckoutPayment } from "@/store/checkoutPayment";
import { checkoutCart, CHECKOUT_SETTINGS, renderInSafeArea } from "@/test/checkoutFixtures";
import { agreeArtworkRights } from "@/test/legalGate";
import { holdVoucherCart } from "@/test/voucherPlaceHarness";

/**
 * The line dropped and GRIDGO has not placed the order (the basket is still a
 * draft after the look-up). The client is told it is not confirmed and that
 * placing it again is safe — not "Nothing was charged", which nobody knows.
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
// The real look-up waits about half a minute for a late order; this one has its answer.
jest.mock("@/lib/checkoutReconcile", () => ({
  ...jest.requireActual("@/lib/checkoutReconcile"),
  reconcileCheckout: jest.fn().mockResolvedValue({ placed: false }),
}));

it("says the order is not confirmed yet and that placing it again is safe", async () => {
  const cart = checkoutCart();
  holdVoucherCart(api as unknown as Parameters<typeof holdVoucherCart>[0], cart);
  jest.mocked(api.getSettings).mockResolvedValue({ ...CHECKOUT_SETTINGS, cash: { enabled: true, limitMinor: 150000 } });
  jest.mocked(api.listOrders).mockResolvedValue([]);
  useSession.setState({ user: { id: "client", role: "client", email: "", name: "Client", accountType: "individual" } });
  useCheckoutPayment.setState({ cartId: cart.id, method: "cash" });
  agreeArtworkRights(`cart:${cart.id}`);
  jest.mocked(api.checkoutCart).mockRejectedValue(new api.ApiError(504, null));
  await renderInSafeArea(<CheckoutScreen />);
  await screen.findByText("Have ₱69.00 ready");
  await fireEvent.press(screen.getByLabelText("Place this order"));

  await screen.findByText(/GRIDGO has not confirmed this order yet/);
  expect(screen.getByText(/the same order cannot be placed twice/)).toBeTruthy();
  expect(screen.queryByText(/Nothing was charged/)).toBeNull();
});
