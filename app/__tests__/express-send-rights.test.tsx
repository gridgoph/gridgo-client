import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { EXPRESS_RIGHTS_SCOPE, PayFooter } from "@/components/express/PayStep";
import * as api from "@/lib/api";
import { choicesKey, defaultPrint } from "@/lib/express";
import { useArtworkRights } from "@/store/artworkRights";
import { expressChoices, useExpress } from "@/store/express";
import { agreeArtworkRights } from "@/test/legalGate";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

/**
 * gridgo-client#479 (production phone test, 2 Dec): Send went through, and
 * for a few seconds before the order screen came up the footer showed the
 * box unticked under a red "Tick that you may print these files". The tick
 * belongs to the order just sent; it is cleared once the screen has gone.
 */

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: mockReplace }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  listExpressShops: jest.fn(async () => []),
  createExpressDraft: jest.fn(),
  getSettings: jest.fn(async () => ({})),
  checkoutExpress: jest.fn(), getCart: jest.fn(),
}));

it("never shows the rights error while a sent order opens, and clears the tick once the screen goes", async () => {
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
  let complete!: () => void;
  jest.mocked(api.getCart).mockResolvedValue({ state: "draft", clientQuote: draft.quote } as never);
  jest.mocked(api.checkoutExpress).mockImplementation(
    () => new Promise((resolve) => { complete = () => resolve({ order: { id: "ord_sent" } } as never); }),
  );

  const view = await renderScreen(<PayFooter />);
  const confirm = "Confirm your print rights above.";
  expect(screen.getByText(confirm)).toBeTruthy();
  const button = screen.getByRole("button", { name: "Place order · ₱40.00" });
  expect(button).toBeDisabled();
  expect(button.props.accessibilityHint).toBe(confirm);
  await fireEvent.press(button);
  expect(api.checkoutExpress).not.toHaveBeenCalled();
  await act(async () => { agreeArtworkRights(EXPRESS_RIGHTS_SCOPE); });
  const ready = screen.getByRole("button", { name: "Place order · ₱40.00" });
  expect(ready).toBeEnabled();
  await fireEvent.press(ready);
  const pending = await screen.findByRole("button", { name: "Placing order…" });
  expect(pending).toBeDisabled();
  await fireEvent.press(pending);
  await waitFor(() => expect(api.checkoutExpress).toHaveBeenCalledTimes(1));
  await act(async () => complete());

  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "ord_sent" } }));
  // Still on screen while the order screen comes up: ticked, no error, no second Send.
  expect(await screen.findByText("Opening your order…")).toBeTruthy();
  expect(screen.queryByText(confirm)).toBeNull();
  expect(api.checkoutExpress).toHaveBeenCalledTimes(1);
  expect(useArtworkRights.getState().agreed[EXPRESS_RIGHTS_SCOPE]).toBe(true);

  await view.unmount();
  expect(useArtworkRights.getState().agreed[EXPRESS_RIGHTS_SCOPE]).toBe(false);
});
