import { waitFor } from "@testing-library/react-native";

import HomeScreen from "@/app/(tabs)/home";
import * as api from "@/lib/api";
import { useExpressGuide } from "@/store/expressGuide";
import { usePriorities } from "@/store/priorities";
import { usePickerResume } from "@/store/pickerResume";
import { renderScreen } from "@/test/renderScreen";
import { resetExpressHome } from "@/test/expressHomeHarness";

const mockPush = jest.fn();

jest.mock("expo-router", () => jest.requireActual("@/test/expressHomeHarness").expressHomeRouter((href: unknown) => mockPush(href)));
jest.mock("@/lib/api", () => jest.requireActual("@/test/expressHomeHarness").expressHomeApiMock());

beforeEach(() => {
  mockPush.mockClear();
  jest.mocked(api.updateExpressGuide).mockClear();
  usePriorities.getState().reset();
  resetExpressHome();
});

// client#441: GRIDGO says today's popup is due; Home opens it once and records the day.
it("opens the mission popup once and tells GRIDGO it was shown today", async () => {
  await renderScreen(<HomeScreen />);

  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/mission"));
  expect(api.updateExpressGuide).toHaveBeenCalledWith("popup_shown", undefined);
  expect(useExpressGuide.getState().popupOpened).toBe(true);
  expect(mockPush.mock.calls.filter(([href]) => href === "/mission")).toHaveLength(1);
});

it("holds the mission popup while a returned receipt waits for the order", async () => {
  usePickerResume.setState({
    recovered: { kind: "express_receipt", userId: "user_1", at: Date.now(), attemptId: "a", orderId: "o", assets: [] },
  });
  await renderScreen(<HomeScreen />);
  await waitFor(() => expect(useExpressGuide.getState().guide?.showPopup).toBe(true));
  expect(mockPush).not.toHaveBeenCalledWith("/mission");
  expect(useExpressGuide.getState().popupOpened).toBe(false);
});

it("lands on Home after first setup without claiming the mission popup was shown", async () => {
  usePriorities.setState({ firstRankingSaved: true });
  await renderScreen(<HomeScreen />);
  await waitFor(() => expect(useExpressGuide.getState().guide?.showPopup).toBe(true));
  expect(mockPush).not.toHaveBeenCalledWith("/mission");
  expect(api.updateExpressGuide).not.toHaveBeenCalledWith("popup_shown", undefined);
  expect(useExpressGuide.getState().popupOpened).toBe(false);
});
