import { fireEvent, screen } from "@testing-library/react-native";
import HomeScreen from "@/app/(tabs)/home";
import OrdersScreen from "@/app/(tabs)/orders";
import * as api from "@/lib/api";
import { usePlatformSettings } from "@/store/platformSettings";
import { useSession } from "@/store/session";
import { renderScreen } from "@/test/renderScreen";

let mockFilter: string | undefined;
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  useLocalSearchParams: () => ({ filter: mockFilter }),
  useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]),
}));

const row = { id: "req", status: "discussing", actionBy: "client", categoryCode: "marketing_collateral", summary: "Flyers · 100", version: 2, expiresAt: "2099-01-02T00:00:00Z" };
beforeEach(() => {
  mockFilter = undefined;
  useSession.setState({ user: { id: "client", role: "client" } as api.User });
  usePlatformSettings.setState({ settings: { newOrderFlow: { enabled: true } } as api.PlatformSettings });
  jest.spyOn(api, "listOrders").mockResolvedValue([]);
  jest.spyOn(api, "listCatalog").mockResolvedValue([]);
  jest.spyOn(api, "getProductCategories").mockResolvedValue([]);
  jest.spyOn(api, "request").mockResolvedValue({ requests: [row, { ...row, id: "pay", status: "agreed", summary: "Cards · 50" },
    { ...row, id: "old", expiresAt: "2000-01-01T00:00:00Z" }, { ...row, id: "other", actionBy: "supplier", summary: "Not my turn" }] });
});
afterEach(() => jest.restoreAllMocks());

it.each([HomeScreen, OrdersScreen])("shows the client's turn on %p and opens that request", async (Screen) => {
  await renderScreen(<Screen />);
  expect(await screen.findByText("Review offer")).toBeTruthy();
  expect(screen.queryByText("Not my turn")).toBeNull();
  if (Screen === OrdersScreen) {
    expect(screen.getByText("Ready to pay")).toBeTruthy();
    expect(screen.queryByText("No print jobs yet")).toBeNull();
  }
  await fireEvent.press(screen.getByText(row.summary));
  expect(mockPush).toHaveBeenCalledWith("/services?category=marketing_collateral&requestId=req");
});

it("skips request reads on the existing flow", async () => {
  usePlatformSettings.setState({ settings: null });
  await renderScreen(<OrdersScreen />);
  expect(await screen.findByText("No print jobs yet")).toBeTruthy();
  expect(api.request).not.toHaveBeenCalledWith("/me/order-flow/requests");
});

it("does not say nothing is waiting when Home opens Needs you with requests and a finished job", async () => {
  mockFilter = "needs_you";
  jest.mocked(api.listOrders).mockResolvedValue([{ id: "finished", title: "Old job", state: "completed",
    fulfillmentMode: "delivery", updatedAt: "2026-09-01T00:00:00Z", createdAt: "2026-09-01T00:00:00Z" } as api.Order]);
  await renderScreen(<OrdersScreen />);
  expect(await screen.findByText("Review offer")).toBeTruthy();
  expect(screen.queryByText("Nothing to show")).toBeNull();
  expect(screen.queryByText(/Nothing is waiting on you/)).toBeNull();
  expect(screen.getByRole("button", { name: "Show all jobs" })).toBeTruthy();
});
