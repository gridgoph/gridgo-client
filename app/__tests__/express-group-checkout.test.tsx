import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import GroupCheckoutScreen from "@/app/express/group/checkout";
import * as api from "@/lib/api";
import { useArtworkRights } from "@/store/artworkRights";
import { useExpressPayment } from "@/store/checkoutPayment";
import { useVouchers } from "@/store/vouchers";
import { printerCard } from "@/test/whoPrintsFixtures";
import { useExpressGroup } from "@/store/expressGroup";
import { useGroupCheckout } from "@/store/groupCheckout";
import { useSession } from "@/store/session";
import { groupFixture } from "@/test/expressGroup";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const router = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
  return { Stack: { Screen: () => null }, useLocalSearchParams: () => ({ id: "grp_1" }), useRouter: () => router };
});
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressGroup: jest.fn(),
  listExpressShops: jest.fn(),
  removeCartVoucher: jest.fn(),
  listVouchers: jest.fn(async () => ({ vouchers: [] })),
  getSettings: jest.fn(async () => ({})),
}));

// gridgo-client#452: the host pays GRIDGO once; delivery is one fare, said once.
it("quotes the whole group with one delivery fee and one pay button", async () => {
  const group = groupFixture({ state: "checkout_open", payBy: new Date(Date.now() + 9 * 60_000).toISOString() });
  useExpressGroup.getState().reset();
  useGroupCheckout.getState().reset();
  useSession.setState({ user: { id: "u_host", name: "Ana Cruz" } as never });
  useExpressGroup.setState({ byId: { grp_1: group } });
  jest.mocked(api.prepareExpressGroup).mockResolvedValue({
    group,
    cartId: "cart_1",
    confirmation: "conf",
    quote: { clientItemSubtotalMinor: 2610, deliveryFeeMinor: 2500, totalMinor: 5110 },
    shop: { supplierId: "s_1", name: "Test Shop", distanceMeters: 2600, location: { lat: 7.08, lng: 125.61, label: "Poblacion" } },
  } as never);
  await renderScreen(<GroupCheckoutScreen />);
  await waitFor(() => expect(api.prepareExpressGroup).toHaveBeenCalledWith("grp_1", null));
  expect(await screen.findByText("Delivery, once")).toBeTruthy();
  expect(screen.getByText("₱25.00")).toBeTruthy();
  expect(screen.getByText("Review prints · ₱51.10")).toBeTruthy();
  expect(screen.getByText("You pay GRIDGO once. Collect each share outside the app.")).toBeTruthy();
  expect(screen.getByText("2 people · 6 pages")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Review prints · ₱51.10" }));
  expect(screen.getByRole("button", { name: /Prints by person/, expanded: true })).toBeTruthy();
  expect(screen.getByText("−₱1.00")).toBeTruthy();
  expect(screen.getAllByText("₱26.05")).toHaveLength(2);
  expect(screen.getByRole("checkbox", { name: "The list looks right", checked: false })).toBeTruthy();
  await fireEvent.press(screen.getByRole("checkbox", { name: "The list looks right" }));
  expect(screen.getByRole("button", { name: "Review rights · ₱51.10" })).toBeEnabled();
});

function startGroup(overrides: Partial<api.ExpressGroup> = {}) {
  const group = groupFixture({ state: "checkout_open", payBy: new Date(Date.now() + 6 * 60_000).toISOString(), ...overrides });
  jest.clearAllMocks();
  useExpressGroup.getState().reset();
  useGroupCheckout.getState().reset();
  useExpressPayment.getState().reset();
  useVouchers.getState().reset();
  useArtworkRights.setState({ agreed: {} });
  useSession.setState({ user: { id: group.host.id } as never });
  useExpressGroup.setState({ byId: { [group.id]: group } });
  return group;
}

function priced(group: api.ExpressGroup, shop = printerCard()): api.ExpressGroupPrepared {
  return {
    group, shop, cartId: "cart_1", confirmation: "checked",
    quote: {
      clientItemSubtotalMinor: 2610, deliveryFeeMinor: group.deliveryFeeMinor, totalMinor: group.totalMinor,
    } as api.ExpressQuote,
  };
}

it("can pick a shop beyond the first three and retry its failed price", async () => {
  const group = startGroup({ fulfillmentMode: "pickup", deliveryFeeMinor: 0, totalMinor: 2610 });
  const shops = Array.from({ length: 7 }, (_, i) => printerCard({ name: "Press " + (i + 1), supplierId: "s" + i }));
  jest.mocked(api.listExpressShops).mockResolvedValueOnce(shops);
  jest.mocked(api.prepareExpressGroup).mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce(priced(group, shops[6]));
  await renderScreen(<GroupCheckoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "See all 7 shops" }));
  await fireEvent.press(screen.getByRole("radio", { name: /Press 7/ }));
  const retry = await screen.findByRole("button", { name: "Retry pricing" });
  expect(screen.queryByText(/Review prints|Pay with/)).toBeNull();
  await fireEvent.press(retry);
  expect(await screen.findByText("Review prints · ₱26.10")).toBeTruthy();
  expect(api.prepareExpressGroup).toHaveBeenCalledTimes(2);
  expect(api.prepareExpressGroup).toHaveBeenLastCalledWith(group.id, "s6");
  expect(screen.getAllByRole("radio")).toHaveLength(1);
  expect(screen.getByRole("radio", { name: /Press 7/, checked: true })).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Change shop" }));
  expect(screen.getAllByRole("radio")).toHaveLength(7);
});

it("a covered group has no transfer, and removing the voucher refreshes shares and requires a fresh review", async () => {
  const group = startGroup();
  const base = priced(group);
  const covered = {
    ...base,
    group: { ...group, totalMinor: 0, members: group.members?.map((member) => ({ ...member, amountOwedMinor: 0 })) },
    confirmation: "covered",
    quote: { ...base.quote, totalMinor: 0, downpaymentMinor: 0, voucherDiscountMinor: 5110,
      voucher: { id: "v1", name: "Group credit", coversOrderTotal: true } },
  } as api.ExpressGroupPrepared;
  jest.mocked(api.prepareExpressGroup).mockResolvedValueOnce(covered).mockResolvedValueOnce(base);
  jest.mocked(api.removeCartVoucher).mockResolvedValueOnce({
    cart: { id: base.cartId, clientQuote: base.quote }, serverTime: new Date().toISOString(),
  } as api.CartVoucherResult);
  await renderScreen(<GroupCheckoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Review prints" }));
  await fireEvent.press(screen.getByRole("checkbox", { name: "The list looks right" }));
  await fireEvent.press(screen.getByRole("checkbox", { name: /I have the right/ }));
  expect(screen.getByRole("button", { name: "Place group order" })).toBeEnabled();
  expect(screen.queryByLabelText(/^Pay with/)).toBeNull();
  expect(screen.getByText("Covered by voucher")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Remove voucher" }));
  expect(await screen.findByText("Review prints · ₱51.10")).toBeTruthy();
  expect(api.removeCartVoucher).toHaveBeenCalledWith("cart_1");
  expect(api.prepareExpressGroup).toHaveBeenCalledTimes(2);
  expect(useGroupCheckout.getState().prepared?.confirmation).toBe("checked");
  expect(screen.getAllByText("₱26.05")).toHaveLength(2);
  expect(screen.getByRole("checkbox", { name: "The list looks right", checked: false })).toBeTruthy();
  await fireEvent.press(screen.getByRole("checkbox", { name: "The list looks right" }));
  expect(screen.getByText("Open QR payment · ₱51.10")).toBeTruthy();
});
