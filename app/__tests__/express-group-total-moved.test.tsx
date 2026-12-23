import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import GroupCheckoutScreen from "@/app/express/group/checkout";
import * as api from "@/lib/api";
import { useArtworkRights } from "@/store/artworkRights";
import { useExpressPayment } from "@/store/checkoutPayment";
import { useExpressGroup } from "@/store/expressGroup";
import { useGroupCheckout } from "@/store/groupCheckout";
import { useSession } from "@/store/session";
import { useVouchers } from "@/store/vouchers";
import { groupFixture } from "@/test/expressGroup";
import { renderScreen } from "@/test/renderScreen";
import { printerCard } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => {
  const router = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
  return { Stack: { Screen: () => null }, useLocalSearchParams: () => ({ id: "grp_1" }), useRouter: () => router };
});
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressGroup: jest.fn(),
  listExpressShops: jest.fn(),
  checkoutExpressGroup: jest.fn(),
  getCart: jest.fn(),
  listVouchers: jest.fn(async () => ({ vouchers: [] })),
  getSettings: jest.fn(async () => ({})),
}));
jest.mock("@/store/artworkRights", () => ({ ...jest.requireActual("@/store/artworkRights"), artworkRightsPayload: jest.fn(async () => null) }));

const priced = (totalMinor: number) => ({
  group: { ...groupFixture({ state: "checkout_open", payBy: new Date(Date.now() + 9 * 60_000).toISOString() }), totalMinor }, shop: printerCard(), cartId: "cart_1", confirmation: `checked_${totalMinor}`,
  quote: { clientItemSubtotalMinor: totalMinor - 2500, deliveryFeeMinor: 2500, totalMinor, downpaymentMinor: totalMinor } as api.ExpressQuote,
}) as api.ExpressGroupPrepared;

/** The host is ready to pay 51.10. */
async function ready() {
  const group = groupFixture({ state: "checkout_open", payBy: new Date(Date.now() + 9 * 60_000).toISOString() });
  useExpressGroup.getState().reset();
  useGroupCheckout.getState().reset();
  useExpressPayment.getState().reset();
  useVouchers.getState().reset();
  useArtworkRights.setState({ agreed: {} });
  useSession.setState({ user: { id: group.host.id } as never });
  useExpressGroup.setState({ byId: { [group.id]: group } });
  jest.mocked(api.prepareExpressGroup).mockReset().mockResolvedValueOnce(priced(5110)).mockResolvedValue(priced(6110));
  await renderScreen(<GroupCheckoutScreen />);
  await fireEvent.press(await screen.findByText("Review prints · ₱51.10"));
  await fireEvent.press(screen.getByRole("checkbox", { name: "The list looks right" }));
  await fireEvent.press(screen.getByRole("checkbox", { name: /I have the right/ }));
  await waitFor(() => {
    useExpressPayment.setState({
      reference: "1234567890123",
      proof: { phase: "stored", fileName: "r.jpg", fileId: "file_old", localUri: null, progress: 1, error: null },
    });
    expect(screen.getByText("Place group order · ₱51.10")).toBeTruthy();
  });
}

it("sends nothing when the receipt changed while the group price was read", async () => {
  await ready();
  let answer: (cart: never) => void = () => undefined;
  jest.mocked(api.getCart).mockImplementation(() => new Promise((resolve) => { answer = resolve as never; }));
  await fireEvent.press(screen.getByText("Place group order · ₱51.10"));
  await waitFor(() => expect(api.getCart).toHaveBeenCalled());
  await act(async () => useExpressPayment.setState({ reference: "9999999999999" }));
  await act(async () => answer({ id: "cart_1", state: "draft", clientQuote: priced(5110).quote } as never));
  expect(await screen.findByText(/changed while it was being sent/)).toBeTruthy();
  expect(api.checkoutExpressGroup).not.toHaveBeenCalled();
});

it("a group total that moved is reviewed again before the host pays, and the old receipt is not used for more", async () => {
  await ready();
  jest.mocked(api.getCart).mockResolvedValue({ id: "cart_1", state: "draft", clientQuote: priced(6110).quote } as never);
  await fireEvent.press(screen.getByText("Place group order · ₱51.10"));

  expect(await screen.findByText(/Your total changed from ₱51\.10 to ₱61\.10\. Your order was not placed/)).toBeTruthy();
  // Reviewed again from the start, and the receipt still says what it was for.
  expect(await screen.findByText("Review prints · ₱61.10")).toBeTruthy();
  expect(screen.getByText("Your receipt is for ₱51.10. ₱61.10 is now due, so ₱10.00 is still to pay.")).toBeTruthy();
  await fireEvent.press(screen.getByRole("checkbox", { name: "The list looks right" }));
  await fireEvent.press(await screen.findByText("Review payment · ₱61.10"));
  expect(api.checkoutExpressGroup).not.toHaveBeenCalled();
});

it("GRIDGO refusing the approved amounts prices the group again for review", async () => {
  await ready();
  jest.mocked(api.getCart).mockResolvedValue({ id: "cart_1", state: "draft", clientQuote: priced(5110).quote } as never);
  jest.mocked(api.checkoutExpressGroup).mockRejectedValueOnce(new api.ApiError(409, { error: "checkout_total_changed" }));
  await fireEvent.press(screen.getByText("Place group order · ₱51.10"));
  expect(await screen.findByText(/Your total changed from ₱51\.10 to ₱61\.10/)).toBeTruthy();
  expect(await screen.findByText("Review prints · ₱61.10")).toBeTruthy();
  expect(jest.mocked(api.checkoutExpressGroup).mock.calls[0][1].approved).toEqual({ expectedTotalMinor: 5110, expectedDueNowMinor: 5110 });
});
