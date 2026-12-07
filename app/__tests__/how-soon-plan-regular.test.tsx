import { fireEvent, screen } from "@testing-library/react-native";

import HowSoonScreen from "@/app/request/how-soon";
import { useHowSoon } from "@/store/howSoon";
import { setHowSoonParams } from "@/test/howSoonHarness";
import { renderScreen } from "@/test/renderScreen";

const mockPush = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/howSoonHarness").howSoonRouter((href: unknown) => mockPush(href)));
jest.mock("@/lib/api", () => jest.requireActual("@/test/howSoonHarness").howSoonApiMock());

// "Plan it for later" on a plan card orders that same card the regular way.
it("starts the card's own product on the date step", async () => {
  setHowSoonParams({ plan: "blue_paper", category: "specialized_prototyping", subcategory: "digital_blueprint_white_paper" });
  useHowSoon.getState().open();
  await renderScreen(<HowSoonScreen />);

  await fireEvent.press(screen.getByTestId("how-soon-regular"));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/request/when",
    params: { subcategory: "digital_blueprint_white_paper", category: "specialized_prototyping" },
  });
});
