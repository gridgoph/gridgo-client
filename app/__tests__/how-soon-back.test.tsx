import { screen } from "@testing-library/react-native";

import HowSoonScreen from "@/app/request/how-soon";
import { useHowSoon } from "@/store/howSoon";
import { setHowSoonParams } from "@/test/howSoonHarness";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => jest.requireActual("@/test/howSoonHarness").howSoonRouter(jest.fn()));
jest.mock("@/lib/api", () => jest.requireActual("@/test/howSoonHarness").howSoonApiMock());

// Back from the files or the date: the question is still there, with the
// answer the client gave drawn as chosen.
it("keeps the earlier answer drawn when the client comes back", async () => {
  setHowSoonParams({});
  useHowSoon.setState({ answer: "regular", prepared: null });
  await renderScreen(<HowSoonScreen />);

  expect(screen.getByTestId("how-soon-regular").props.accessibilityState).toMatchObject({ checked: true });
  expect(screen.getByTestId("how-soon-soon").props.accessibilityState).toMatchObject({ checked: false });
});

it("draws no answer on a fresh question", async () => {
  setHowSoonParams({});
  useHowSoon.getState().open();
  await renderScreen(<HowSoonScreen />);

  expect(screen.getByTestId("how-soon-regular").props.accessibilityState).toMatchObject({ checked: false });
  expect(screen.getByTestId("how-soon-soon").props.accessibilityState).toMatchObject({ checked: false });
});
