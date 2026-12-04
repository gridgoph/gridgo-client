import { screen } from "@testing-library/react-native";

import { AcceptFirstScreen, resetOpenedDiscussionChats } from "@/components/express/AcceptFirstScreen";
import { FIXED_NOW, seedRequest } from "@/test/acceptFirstFixtures";
import { choiceOrder, discussingOrder } from "@/test/priceDiscussionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true, dismissTo: jest.fn() };
// The order screen under an open chat: mounted, never focused, so no focus effect runs.
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => mockRouter,
  useFocusEffect: () => undefined,
}));

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
  resetOpenedDiscussionChats();
});

const props = { previous: null, now: FIXED_NOW, onResult: jest.fn(), onShowOrder: jest.fn() };

it("does not push a second chat from under the one already open", async () => {
  await renderScreen(<AcceptFirstScreen order={discussingOrder()} {...props} />);
  expect(screen.getByText("Lantaw Prints wants to discuss the price")).toBeTruthy();
  expect(mockRouter.push).not.toHaveBeenCalled();
});

it("does not draw a second no-deal sheet over the chat's own", async () => {
  await renderScreen(<AcceptFirstScreen order={choiceOrder()} {...props} />);
  expect(screen.getByText("No deal with Lantaw Prints")).toBeTruthy();
  expect(screen.queryByText("No problem. Where should it go?")).toBeNull();
});
