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
  // Only one draft and one send action, even while the panel is open.
  expect((await screen.findAllByText(`How was ${SHOP_A.name}?`)).length).toBe(1);
  expect(screen.getAllByText("Other customers may see your review with your first name and last initial.").length).toBe(1);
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
it("moves the draft onto the order when the one-time prompt closes", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(pickedUp());
  await renderScreen(<ExpressOrderRoute />);
  await fireEvent.press(await screen.findByRole("radio", { name: "4 stars, Good" }));
  await fireEvent.press(screen.getByRole("checkbox", { name: "Clear print" }));
  await fireEvent.changeText(screen.getByLabelText("Comment (optional)"), "Page one\nPage two");
  await fireEvent.press(screen.getByRole("button", { name: "Not now" }));
  expect(screen.queryByRole("button", { name: "Not now" })).toBeNull();
  expect(screen.getByRole("radio", { name: "4 stars, Good", checked: true })).toBeOnTheScreen();
  expect(screen.getByRole("checkbox", { name: "Clear print", checked: true })).toBeOnTheScreen();
  expect(screen.getByLabelText("Comment (optional)")).toHaveDisplayValue("Page one\nPage two");
  expect(screen.getByRole("button", { name: "Send rating" })).toBeEnabled();
  expect(useRatingPrompt.getState().skipped).toEqual(["order_1"]);
});
