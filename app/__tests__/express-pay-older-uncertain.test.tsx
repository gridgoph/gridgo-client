import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { EXPRESS_RIGHTS_SCOPE, PayFooter } from "@/components/express/PayStep";
import * as api from "@/lib/api";
import { choicesKey, defaultPrint } from "@/lib/express";
import { REGULAR_BLOCKED, regularSwitchBlocked } from "@/lib/howSoon";
import { expressChoices, useExpress } from "@/store/express";
import { agreeArtworkRights } from "@/test/legalGate";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  listExpressShops: jest.fn(async () => []),
  createExpressDraft: jest.fn(),
  getSettings: jest.fn(async () => ({})),
  getCart: jest.fn(),
  checkoutExpress: jest.fn(),
}));

// Review of #564, blocker A: an older checkout whose outcome is unknown stays
// unsettled when a replacement cart is refused for sure. Only an answer about
// that cart settles it.
it("keeps an older uncertain checkout when a newer cart is refused", async () => {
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
  // Cart A went out earlier and GRIDGO never answered for sure.
  useExpress.getState().beginExpressCheckout("cart_a", Date.now() - 60_000);
  useExpress.getState().settleExpressCheckout("cart_a", "unknown");
  const key = choicesKey(expressChoices(useExpress.getState()));
  const draft = {
    cartId: "cart_b",
    confirmation: "conf_b",
    shop: printerCard(),
    paymentTiming: "after_acceptance",
    quote: { clientItemSubtotalMinor: 4_000, deliveryFeeMinor: null, totalMinor: 4_000, downpaymentMinor: 4_000 },
  } as unknown as api.ExpressDraft;
  useExpress.setState({ draft: { status: "ready", key, draft } });
  useExpress.getState().setTicked(true);
  agreeArtworkRights(EXPRESS_RIGHTS_SCOPE);
  jest.mocked(api.getCart).mockResolvedValue({ state: "draft", clientQuote: draft.quote } as never);
  jest.mocked(api.checkoutExpress).mockRejectedValue(new api.ApiError(409, { error: "express_payment_unavailable" }));

  await renderScreen(<PayFooter />);
  await fireEvent.press(screen.getByText("Place order · ₱40.00"));

  await waitFor(() => expect(api.checkoutExpress).toHaveBeenCalledWith("cart_b", expect.anything()));
  await waitFor(() => expect(useExpress.getState().checkouts.cart_b).toBeUndefined());
  expect(useExpress.getState().checkouts.cart_a).toBeTruthy();
  expect(regularSwitchBlocked(useExpress.getState())).toBe(REGULAR_BLOCKED);
});
