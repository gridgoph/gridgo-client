import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { EXPRESS_RIGHTS_SCOPE, PayFooter } from "@/components/express/PayStep";
import * as api from "@/lib/api";
import { choicesKey, defaultPrint } from "@/lib/express";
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
jest.mock("@/store/artworkRights", () => ({
  ...jest.requireActual("@/store/artworkRights"),
  artworkRightsPayload: jest.fn(async () => {
    throw new Error("The artwork rights statement could not be read.");
  }),
}));

// Nothing left the phone: the claim taken at the tap is let go again.
it("lets the claim go when the rights read fails before anything is sent", async () => {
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
  await waitFor(() => expect(useExpress.getState().checkouts).toEqual({}));
  expect(api.checkoutExpress).not.toHaveBeenCalled();
});
