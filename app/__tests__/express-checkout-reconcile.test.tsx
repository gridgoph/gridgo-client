import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { EXPRESS_RIGHTS_SCOPE, PayFooter } from "@/components/express/PayStep";
import * as api from "@/lib/api";
import { choicesKey, defaultPrint } from "@/lib/express";
import { agreeArtworkRights } from "@/test/legalGate";
import { expressChoices, useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

/**
 * Express checkout ran past the phone's deadline and GRIDGO answered the
 * retry with `409 cart_checked_out`: the order exists. The client is taken to
 * it, told it was placed — never "Your order was not placed".
 */

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: mockReplace }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  listExpressShops: jest.fn(async () => []),
  createExpressDraft: jest.fn(),
  getSettings: jest.fn(async () => ({})),
  getCart: jest.fn(),
  checkoutExpress: jest.fn(),
}));

it("opens the order GRIDGO already placed instead of saying it was not placed", async () => {
  useExpress.getState().reset();
  useExpress.setState({
    step: "pay",
    files: [WHO_PRINTS_FILE],
    prints: [defaultPrint(WHO_PRINTS_FILE)],
    place: { lat: 7.07, lng: 125.61, label: "My location", addressId: null },
    fulfilment: "pickup",
    whoPrints: "off",
    shops: [printerCard()],
    supplierId: "shop_1",
  });
  const key = choicesKey(expressChoices(useExpress.getState()));
  const draft = {
    cartId: "cart_1",
    confirmation: "conf_1",
    shop: printerCard(),
    paymentTiming: "after_acceptance",
    quote: { clientItemSubtotalMinor: 4_000, deliveryFeeMinor: null, totalMinor: 4_000, downpaymentMinor: 4_000 },
  } as unknown as api.ExpressDraft;
  useExpress.setState({ draft: { status: "ready", key, draft } });
  useExpress.getState().setTicked(true);
  agreeArtworkRights(EXPRESS_RIGHTS_SCOPE);
  jest.mocked(api.checkoutExpress).mockRejectedValue(new api.ApiError(409, { error: "cart_checked_out" }));
  jest.mocked(api.getCart).mockResolvedValue({ id: "cart_1", state: "checked_out", checkedOutOrderId: "ord_x" } as never);

  await renderScreen(<PayFooter />);
  fireEvent.press(screen.getByText("Place order · ₱40.00"));

  // Checkout carries the basket's idempotency key.
  await waitFor(() =>
    expect(api.checkoutExpress).toHaveBeenCalledWith("cart_1", expect.objectContaining({ idempotencyKey: expect.any(String) })),
  );
  expect(await screen.findByText("Your order was placed.")).toBeTruthy();
  expect(screen.queryByText(/not placed/)).toBeNull();
  await waitFor(
    () => expect(mockReplace).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "ord_x" } }),
    { timeout: 3000 },
  );
});
