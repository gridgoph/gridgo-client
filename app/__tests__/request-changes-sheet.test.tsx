import { fireEvent, render, screen } from "@testing-library/react-native";

import { Platform } from "react-native";

import RequestChangesSheet from "@/app/order/request-changes";

const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ orderId: "ord_1" }),
  useRouter: () => ({ back: mockBack }),
}));
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 59, right: 0, bottom: 34, left: 0 }),
}));

it("keeps actions inside the safe area and uses the platform’s own dismissal path", async () => {
  await render(<RequestChangesSheet />);
  expect(screen.getByTestId("request-changes-surface")).toHaveStyle({ paddingBottom: 42 });
  expect(screen.getByRole("button", { name: "Request changes" })).toBeDisabled();
  const scrim = screen.queryByLabelText("Close", { includeHiddenElements: true });
  if (Platform.OS === "ios") {
    // iOS draws a scrim outside the modal surface. Screen readers use Cancel.
    expect(scrim).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Close", { includeHiddenElements: true }));
  } else {
    // Android draws the form sheet and scrim itself.
    expect(scrim).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
  }
  expect(mockBack).toHaveBeenCalledTimes(1);
});
