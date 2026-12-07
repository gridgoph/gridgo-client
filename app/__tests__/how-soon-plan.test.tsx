import { fireEvent, screen } from "@testing-library/react-native";

import HowSoonScreen from "@/app/request/how-soon";
import { useHowSoon } from "@/store/howSoon";
import { setHowSoonParams } from "@/test/howSoonHarness";
import { renderScreen } from "@/test/renderScreen";

const mockPush = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/howSoonHarness").howSoonRouter((href: unknown) => mockPush(href)));
jest.mock("@/lib/api", () => jest.requireActual("@/test/howSoonHarness").howSoonApiMock());

// A plan card: "As soon as possible" opens Express on that plan, as the card did.
it("opens Express on the card's plan for as soon as possible", async () => {
  setHowSoonParams({ plan: "blue_paper", category: "specialized_prototyping", subcategory: "digital_blueprint_white_paper" });
  useHowSoon.getState().open();
  await renderScreen(<HowSoonScreen />);

  await fireEvent.press(screen.getByTestId("how-soon-soon"));
  // The card rides along, so "Order the regular way" can order that same card.
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/express",
    params: { plan: "blue_paper", category: "specialized_prototyping", subcategory: "digital_blueprint_white_paper", from: "how-soon" },
  });
});
