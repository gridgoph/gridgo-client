import { fireEvent, screen } from "@testing-library/react-native";

import { EXPRESS_RIGHTS_SCOPE, PayFooter } from "@/components/express/PayStep";
import * as api from "@/lib/api";
import { choicesKey, defaultPrint } from "@/lib/express";
import { regularSwitchBlocked } from "@/lib/howSoon";
import { expressChoices, useExpress } from "@/store/express";
import { agreeArtworkRights } from "@/test/legalGate";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: mockReplace }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  listExpressShops: jest.fn(async () => []),
  createExpressDraft: jest.fn(),
  getSettings: jest.fn(async () => ({})),
  getCart: jest.fn(),
  checkoutExpress: jest.fn(async () => ({ order: { id: "ord_late" } })),
}));
let releaseRights: (value: null) => void = () => undefined;
jest.mock("@/store/artworkRights", () => ({
  ...jest.requireActual("@/store/artworkRights"),
  artworkRightsPayload: jest.fn(() => new Promise((resolve) => (releaseRights = resolve))),
}));

// Review of #564: the Pay tap claims its cart before the first await, so the
// switch is closed from that instant; a tap left behind by the client leaving
// that Express attempt neither sends nor navigates.
it("claims the cart at the tap, and a tap left behind never sends", async () => {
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

  await renderScreen(<PayFooter />);
  await fireEvent.press(screen.getByText("Place order · ₱40.00"));
  expect(useExpress.getState().checkouts.cart_1).toBeTruthy();
  expect(regularSwitchBlocked(useExpress.getState())).not.toBeNull();

  // The client leaves this Express attempt while the rights read is still out.
  useExpress.getState().reset();
  releaseRights(null);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(api.checkoutExpress).not.toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();
});
