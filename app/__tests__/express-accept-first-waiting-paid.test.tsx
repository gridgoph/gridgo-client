import { screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { acceptFirstOrder, seedRequest, SHOP_A } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  const router = { push: jest.fn(), replace: jest.fn(), canGoBack: () => true };
  return {
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ id: "order_1" }),
    useRouter: () => router,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  listOrderRefunds: jest.fn(async () => []),
  getSettings: jest.fn(async () => ({ deliveryFeeBands: [] })),
}));

// gg-e2e-dev-run-e C7 (shots 149, 152): the client accepted a new shop after
// paying. The wait used to say "You pay once they accept" and "Pay · after
// they accept" to someone who had already paid.
it("says the order is already paid while the new shop decides", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(
    acceptFirstOrder({
      payments: {
        initial: { status: "confirmed", amountMinor: 4350, method: "qr_manual" },
        final_online: { status: "not_required", amountMinor: 0, method: "qr_manual" },
      },
    } as never),
  );
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText(`Asking ${SHOP_A.name}`)).toBeTruthy();
  expect(screen.getByLabelText("Already paid, done")).toBeTruthy();
  expect(screen.queryByText(/You pay once they accept/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Pay · after they accept" })).toBeNull();
  expect(screen.getByRole("button", { name: "Already paid" }).props.accessibilityState).toMatchObject({ disabled: true });
  // The window GRIDGO gives the shop, and no "nothing is charged" to a payer.
  expect(screen.getByText("No answer in 1 minute, or they say no? We send it to the next nearest open shop automatically.")).toBeTruthy();
  // GRIDGO refuses to cancel a paid request (409 express_cancel_unavailable):
  // no Cancel and no "Nothing was charged"; GRIDGO support is the way on.
  expect(screen.queryByText("Cancel request")).toBeNull();
  expect(screen.getByRole("button", { name: "Message GRIDGO" })).toBeTruthy();
});

it("says what is paid, and asks for nothing, while a balance is still to come", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(
    acceptFirstOrder({
      downpaymentPercent: 75,
      balanceMinor: 1100,
      payments: { downpayment: { status: "confirmed", amountMinor: 3250, method: "qr_manual" }, balance: { status: "pending", amountMinor: 1100, method: "qr_manual" } },
    } as never),
  );
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByLabelText("Downpayment paid, balance later, done")).toBeTruthy();
  expect(screen.queryByText(/Already paid|Nothing is charged|You pay once they accept/)).toBeNull();
  expect(screen.queryByRole("button", { name: /Pay ·/ })).toBeNull();
  expect(screen.queryByText("Cancel request")).toBeNull();
});

it("names no duration when the shop's window is not in the order, and never cuts an unnamed shop to \"the\"", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(acceptFirstOrder({ supplierId: "shop_unknown" } as never, { acceptWindowSeconds: undefined }));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText(/^If they don't answer in time, or say no, we send it to the next nearest open shop automatically\. Nothing is charged\.$/)).toBeTruthy();
  expect(screen.queryByText(/minute|an hour/)).toBeNull();
  expect(screen.getByRole("button", { name: "Message the shop" })).toBeTruthy();
});

it("states the shop's real window, not a fixed minute", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(acceptFirstOrder({}, { acceptWindowSeconds: 120 }));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText(/^No answer in 2 minutes, or they say no\?.*Nothing is charged\.$/)).toBeTruthy();
});
