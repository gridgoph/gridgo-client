import { fireEvent, screen } from "@testing-library/react-native";

import HowSoonScreen from "@/app/request/how-soon";
import { useHowSoon } from "@/store/howSoon";
import { setHowSoonParams } from "@/test/howSoonHarness";
import { renderScreen } from "@/test/renderScreen";

const mockPush = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/howSoonHarness").howSoonRouter((href: unknown) => mockPush(href)));
jest.mock("@/lib/api", () => jest.requireActual("@/test/howSoonHarness").howSoonApiMock());

beforeEach(() => {
  setHowSoonParams({});
  useHowSoon.getState().open();
});

// Captain, 7 December 2026: one question before files. Drawn from what the
// app holds: no read at all, and "As soon as possible" is Express as before.
it("asks how soon with two plain choices, reads nothing, and opens Express for as soon as possible", async () => {
  const fetchSpy = jest.spyOn(global, "fetch");
  await renderScreen(<HowSoonScreen />);

  expect(screen.getByRole("header", { name: "How soon do you need it?" })).toBeTruthy();
  const soon = screen.getByRole("radio", { name: "As soon as possible. Upload your files first, then pick a shop near you that can print now." });
  expect(screen.getByRole("radio", { name: "Plan it for later. Pick a day first. GRIDGO matches a shop, then you choose options and add your file." })).toBeTruthy();
  expect(soon.props.accessibilityState).toMatchObject({ checked: false });
  // No prices, fees or the word Express on the question.
  expect(screen.queryByText(/₱|fee|Express/)).toBeNull();
  expect(fetchSpy).not.toHaveBeenCalled();

  await fireEvent.press(soon);
  // Express is told the question opened it, so "Order the regular way" can take both off the stack.
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/express", params: { from: "how-soon" } });
  expect(useHowSoon.getState().answer).toBe("soon");
  fetchSpy.mockRestore();
});
