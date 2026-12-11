import { screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { pinOrder, pinTracker } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
import { useExpressRequest } from "@/store/expressRequest";
import { useExpressShops } from "@/store/expressShops";
import { useRatingPrompt } from "@/store/ratingPrompt";

const mockRouter = { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ id: "order_1" }),
    useRouter: () => mockRouter,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  listOrderRefunds: jest.fn(async () => []),
  getFriendPass: jest.fn(async () => {
    throw new Error("off");
  }),
}));

// Invented sample shop: the order itself names it (gridgo-api#484).
const SHOP_NAME = "Sample Copy Corner";
const LOGO = { fileId: "file_logo", url: "/catalog/media/file_logo", downloadUrl: "https://files.example.test/logo.png", downloadUrlExpiresAt: "2099-01-01T00:00:00.000Z" };

/** Handed over with the PIN on a phone that never saw the map for it. */
function pickedUp(identity: Partial<api.Order>) {
  return pinOrder(
    { status: "picked_up" },
    { state: "issue_window_open", rated: false, tracker: pinTracker({ status: "picked_up", ratingDue: true }), ...identity } as never,
  );
}

beforeEach(() => {
  // Nothing remembered from the map: the order is the only source.
  useExpressRequest.setState({ requests: {} });
  useExpressShops.setState({ shops: {} });
  useRatingPrompt.setState({ hydrated: true, skipped: [] });
});

// 18CA1296: the rating names the shop from the order, with its logo.
it("names the shop and shows its logo from the order", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(pickedUp({ shopName: SHOP_NAME, logo: LOGO }));
  await renderScreen(<ExpressOrderRoute />);
  expect((await screen.findAllByText(`How was ${SHOP_NAME}?`)).length).toBe(2);
  const logos = screen.getAllByLabelText(`${SHOP_NAME} logo`);
  expect(logos.length).toBe(2);
  // expo-image hands its host view an array; the logo is cached under its file (no copies here).
  expect(logos[0].props.source).toEqual([{ uri: LOGO.downloadUrl, cacheKey: LOGO.fileId }]);
  expect(screen.queryByText("SC")).toBeNull();
});

it("falls back to initials only when the order has no logo", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(pickedUp({ shopName: SHOP_NAME, logo: null }));
  await renderScreen(<ExpressOrderRoute />);
  expect((await screen.findAllByText(`How was ${SHOP_NAME}?`)).length).toBe(2);
  expect(screen.getAllByText("SC").length).toBe(2);
  expect(screen.queryByLabelText(`${SHOP_NAME} logo`)).toBeNull();
});

it("still says the shop when neither the order nor the phone knows its name", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(pickedUp({}));
  await renderScreen(<ExpressOrderRoute />);
  expect((await screen.findAllByText("How was the shop?")).length).toBe(2);
});
