import { fireEvent, screen } from "@testing-library/react-native";

import NotFoundScreen from "@/app/+not-found";
import { renderScreen } from "@/test/renderScreen";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({ Stack: { Screen: () => null }, useRouter: () => ({ replace: mockReplace }) }));

it("an unknown link leads back to Home", async () => {
  await renderScreen(<NotFoundScreen />);
  expect(screen.getByText("This page isn't here")).toBeTruthy();
  await fireEvent.press(screen.getByText("Go to Home"));
  expect(mockReplace).toHaveBeenCalledWith("/");
});
