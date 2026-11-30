import { fireEvent, screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { pinOrder, pinTracker, seedRequest, SHOP_A } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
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

/** Handed over with the PIN: GRIDGO says the rating is due. */
function pickedUp(rated = false) {
  return pinOrder(
    { status: "picked_up" },
    { state: "issue_window_open", rated, tracker: pinTracker({ status: "picked_up", ratingDue: true }) } as never,
  );
}

beforeEach(() => {
  seedRequest();
  useRatingPrompt.setState({ hydrated: true, skipped: [] });
});

// 18CA1296, 1: the panel pops up right after the PIN hand-over.
it("asks how the shop was, with Send rating and Not now", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(pickedUp());
  await renderScreen(<ExpressOrderRoute />);
  // The panel and the card it leaves behind on the page.
  expect((await screen.findAllByText(`How was ${SHOP_A.name}?`)).length).toBe(2);
  expect(screen.getAllByText("Your stars show on their shop, so other students know who prints well.").length).toBe(2);
  expect(screen.getByRole("button", { name: "Not now" })).toBeTruthy();
});

it("does not ask again for an order already skipped, and keeps the card", async () => {
  useRatingPrompt.setState({ hydrated: true, skipped: ["order_1"] });
  jest.mocked(api.getOrder).mockResolvedValue(pickedUp());
  await renderScreen(<ExpressOrderRoute />);
  expect((await screen.findAllByText(`How was ${SHOP_A.name}?`)).length).toBe(1);
  expect(screen.queryByRole("button", { name: "Not now" })).toBeNull();
});

it("asks nothing once the order is rated", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(pickedUp(true));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Thanks for printing with GRIDGO.")).toBeTruthy();
  expect(screen.queryByText(`How was ${SHOP_A.name}?`)).toBeNull();
});

// Presses spend the file: last.
it("remembers Not now for this order", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(pickedUp());
  await renderScreen(<ExpressOrderRoute />);
  fireEvent.press(await screen.findByRole("button", { name: "Not now" }));
  expect(useRatingPrompt.getState().skipped).toEqual(["order_1"]);
});
