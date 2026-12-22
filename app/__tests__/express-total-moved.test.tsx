import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { EXPRESS_RIGHTS_SCOPE, PayFooter } from "@/components/express/PayStep";
import * as api from "@/lib/api";
import { choicesKey, defaultPrint } from "@/lib/express";
import { expressChoices, useExpress } from "@/store/express";
import { useNewTotals } from "@/store/newTotals";
import { useVouchers } from "@/store/vouchers";
import { agreeArtworkRights } from "@/test/legalGate";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

/** Express has the same rule: its confirmation does not cover the price. */

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  listExpressShops: jest.fn(async () => []),
  createExpressDraft: jest.fn(),
  getSettings: jest.fn(async () => ({})),
  getCart: jest.fn(),
  getCartVoucher: jest.fn(),
  checkoutExpress: jest.fn(),
}));
jest.mock("@/store/artworkRights", () => ({ ...jest.requireActual("@/store/artworkRights"), artworkRightsPayload: jest.fn(async () => null) }));

const quote = (totalMinor: number | null) =>
  ({ clientItemSubtotalMinor: totalMinor, deliveryFeeMinor: null, totalMinor, downpaymentMinor: totalMinor }) as unknown as api.ExpressQuote;
const reads = (totalMinor: number | null) =>
  jest.mocked(api.getCart).mockResolvedValue({ id: "cart_1", state: "draft", clientQuote: quote(totalMinor) } as never);

async function show() {
  jest.clearAllMocks();
  useVouchers.getState().reset();
  useNewTotals.getState().reset();
  useExpress.getState().reset();
  useExpress.setState({
    step: "pay", files: [WHO_PRINTS_FILE], prints: [defaultPrint(WHO_PRINTS_FILE)],
    place: { lat: 7.07, lng: 125.61, label: "My location", addressId: null },
    fulfilment: "pickup", whoPrints: "off", shops: [printerCard()], supplierId: "shop_1",
  });
  const key = choicesKey(expressChoices(useExpress.getState()));
  const draft = { cartId: "cart_1", confirmation: "conf_1", shop: printerCard(), paymentTiming: "after_acceptance", quote: quote(4000) } as unknown as api.ExpressDraft;
  useExpress.setState({ draft: { status: "ready", key, draft } });
  useExpress.getState().setTicked(true);
  agreeArtworkRights(EXPRESS_RIGHTS_SCOPE);
  jest.mocked(api.checkoutExpress).mockRejectedValue(new api.ApiError(409, { error: "payment_invalid" }));
  await renderScreen(<PayFooter />);
}

it.each([[5000, "₱50.00"], [3000, "₱30.00"]])("a moved total (%s) is agreed to before the order goes out", async (total, shown) => {
  await show();
  reads(total);
  await fireEvent.press(screen.getByText("Place order · ₱40.00"));
  expect(await screen.findByText(new RegExp(`Your total changed from ₱40\\.00 to ${shown.replace(".", "\\.")}`))).toBeTruthy();
  expect(screen.getByRole("button", { name: `Place order · ${shown}` })).toBeDisabled();
  expect(api.checkoutExpress).not.toHaveBeenCalled();
  expect(useExpress.getState().checkouts).toEqual({});
  // Leaving Pay and coming back still asks.
  await screen.unmount();
  await renderScreen(<PayFooter />);
  expect(screen.getByRole("button", { name: `Place order · ${shown}` })).toBeDisabled();
  await fireEvent.press(screen.getByRole("checkbox", { name: `I agree to the new total of ${shown}` }));
  await fireEvent.press(screen.getByText(`Place order · ${shown}`));
  await waitFor(() => expect(api.checkoutExpress).toHaveBeenCalledTimes(1));
});

it("sends nothing when the price can't be read", async () => {
  await show();
  jest.mocked(api.getCart).mockRejectedValue(new Error("offline"));
  await fireEvent.press(screen.getByText("Place order · ₱40.00"));
  expect(await screen.findByText(/confirm the total/)).toBeTruthy();
  expect(api.checkoutExpress).not.toHaveBeenCalled();
});

it("a shop that closed meanwhile is said as before, with nothing sent", async () => {
  await show();
  reads(null);
  await fireEvent.press(screen.getByText("Place order · ₱40.00"));
  expect(await screen.findByText("That shop just closed. Choose another shop.")).toBeTruthy();
  expect(api.checkoutExpress).not.toHaveBeenCalled();
});
