import { act, screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { acceptedOrder, payStartAsOlderGridgo, QR_OPTION } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";

let mockReadOrder: () => Promise<void> = async () => undefined;
// The order screen sits under the shop chat: it never receives focus.
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: "order_1" }),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true }),
  useFocusEffect: () => undefined,
}));
jest.mock("@/hooks/useLiveRefresh", () => ({
  useLiveRefresh: (resources: string[], read: () => Promise<void>) => {
    if (resources.includes("orders")) mockReadOrder = read;
  },
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  getSettings: jest.fn(async () => ({ expressPriceLoweringEnabled: true })),
  listOrderRefunds: jest.fn(async () => []),
}));

beforeEach(() => payStartAsOlderGridgo());

// Review of #558, finding 3: the shop accepts while the order is under the chat. Nothing starts
// paying until the client opens Pay themselves, so the file can still change.
it("never starts paying from a screen the client is not looking at", async () => {
  const waiting = acceptedOrder([QR_OPTION], { status: "waiting", payment: null as never }, { state: "supplier_assigned" });
  jest.mocked(api.getOrder).mockResolvedValue(waiting);
  await renderScreen(<ExpressOrderRoute />);
  jest.mocked(api.getOrder).mockResolvedValue(acceptedOrder([QR_OPTION]));
  await act(async () => mockReadOrder());
  expect(await screen.findByRole("button", { name: "Show QR to pay ₱43.50" })).toBeTruthy();
  expect(api.startExpressPayment).not.toHaveBeenCalled();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
});
