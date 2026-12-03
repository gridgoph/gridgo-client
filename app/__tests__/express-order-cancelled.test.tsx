import { screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { acceptFirstOrder } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  const router = { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true };
  return {
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ id: "order_af" }),
    useRouter: () => router,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  listOrderRefunds: jest.fn(async () => []),
}));

// UX review C-16: a cancelled request that cost nothing was a dead end with
// only "Order details". It offers the map again with the same files, and Home.
it("offers another shop with the same files, and a way Home", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(
    acceptFirstOrder({ state: "cancelled" } as Partial<api.Order>, { status: "cancelled", acceptBy: null, refundRequired: false }),
  );
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Nothing was charged.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Choose another shop" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Back to Home" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Order details" })).toBeTruthy();
});
