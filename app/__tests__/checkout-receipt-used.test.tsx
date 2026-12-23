import { cleanup, fireEvent, screen } from "@testing-library/react-native";

import CheckoutScreen from "@/app/checkout";
import * as api from "@/lib/api";
import { useCart } from "@/store/cart";
import { useCheckoutPayment } from "@/store/checkoutPayment";
import { checkoutCart, CHECKOUT_SETTINGS, renderInSafeArea } from "@/test/checkoutFixtures";
import { agreeArtworkRights } from "@/test/legalGate";
import { multiCart } from "@/test/multiShopFixtures";
import { holdVoucherCart } from "@/test/voucherPlaceHarness";

/** A receipt or reference GRIDGO refuses at checkout: what to change is said, and the form stays. */

const mockRouter = { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), back: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getSettings: jest.fn(), getCart: jest.fn(), listAddresses: jest.fn(), listOrders: jest.fn(), listVouchers: jest.fn(), checkoutCart: jest.fn(), recordFunnel: jest.fn() }));
const mockReset = jest.fn();
jest.mock("@/hooks/usePaymentProof", () => ({
  usePaymentProof: () => ({
    state: { phase: "stored", fileName: "receipt.jpg", fileId: "file_proof", localUri: "file://receipt.jpg", progress: 1, error: null },
    ocr: { status: "idle", reference: null },
    pick: jest.fn(),
    reset: mockReset,
  }),
}));

afterEach(async () => {
  await cleanup();
});

const PROOF = ["payment_proof_already_used", "That receipt was already used on another order. Attach the receipt for this payment."];
const REFERENCE = ["payment_reference_already_used", "That reference was already used on another order. Check the reference number on your receipt."];

it.each([
  ["one shop", () => checkoutCart(), ...PROOF],
  ["one shop", () => checkoutCart(), ...REFERENCE],
  ["several shops", () => multiCart(2), ...PROOF],
  ["several shops", () => multiCart(2), ...REFERENCE],
] as [string, () => api.Cart, string, string][])("%s: %#", async (_shops, build, error, line) => {
  jest.clearAllMocks();
  const cart = build();
  holdVoucherCart(api as unknown as Parameters<typeof holdVoucherCart>[0], cart);
  jest.mocked(api.getSettings).mockResolvedValue(CHECKOUT_SETTINGS);
  jest.mocked(api.listOrders).mockResolvedValue([]);
  jest.mocked(api.checkoutCart).mockReset().mockRejectedValue(new api.ApiError(409, { error }));
  useCheckoutPayment.setState({ cartId: cart.id, method: "qr_manual", reference: "1234567890123" });
  agreeArtworkRights(`cart:${cart.id}`);
  await renderInSafeArea(<CheckoutScreen />);
  await fireEvent.press(await screen.findByLabelText("Place this order"));

  expect(await screen.findByText(line)).toBeTruthy();
  expect(screen.queryByText(/try again/i)).toBeNull();
  expect(api.checkoutCart).toHaveBeenCalledTimes(1);
  expect(useCart.getState().cart?.id).toBe(cart.id);
  expect(useCheckoutPayment.getState().reference).toBe("1234567890123");
  expect(mockReset).not.toHaveBeenCalled();
  expect(mockRouter.push).not.toHaveBeenCalled();
});
