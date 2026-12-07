import { fireEvent, screen } from "@testing-library/react-native";

import HowSoonScreen from "@/app/request/how-soon";
import { useHowSoon } from "@/store/howSoon";
import { setHowSoonParams } from "@/test/howSoonHarness";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => jest.requireActual("@/test/howSoonHarness").howSoonRouter(jest.fn()));
jest.mock("@/lib/api", () => jest.requireActual("@/test/howSoonHarness").howSoonApiMock());

// Finding 4: once "Plan it for later" has started this order, the ticked
// answer continues the same order with the same product when tapped again.
it("keeps the regular order it started, so the ticked answer continues it", async () => {
  setHowSoonParams({});
  useHowSoon.getState().open();
  await renderScreen(<HowSoonScreen />);

  await fireEvent.press(screen.getByTestId("how-soon-regular"));
  expect(useHowSoon.getState().prepared).toEqual({ category: "document_publication", subcategory: "document_printing" });
});
