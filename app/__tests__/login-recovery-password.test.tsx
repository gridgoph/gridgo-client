import { act, fireEvent, screen } from "@testing-library/react-native";

import LoginScreen from "@/app/(auth)/login";
import { PASSWORD_RULE } from "@/lib/signup";
import { useLoginFlow } from "@/store/loginFlow";
import { renderScreen } from "@/test/renderScreen";

const mockSubmit = jest.fn();

jest.mock("@clerk/expo", () => ({
  useSignIn: () => ({ signIn: { resetPasswordEmailCode: { submitPassword: mockSubmit } } }),
  useAuth: () => ({ isLoaded: true, isSignedIn: false }),
  useClerk: () => ({}),
}));
jest.mock("expo-router", () => ({ useRouter: () => ({}) }));
jest.mock("expo-router/react-navigation", () => ({
  ...jest.requireActual("expo-router/react-navigation"),
  usePreventRemove: jest.fn(),
}));
jest.mock("@/components/auth/ProviderButtons", () => ({ ProviderButtons: () => null }));

it("shows a leaked password beside the recovery field and clears it on edit", async () => {
  const refusal = "This password has been found in a breach.";
  mockSubmit.mockResolvedValue({
    error: { errors: [{ code: "form_password_pwned", longMessage: refusal }] },
  });
  await renderScreen(<LoginScreen />);
  await act(() => useLoginFlow.getState().enterNewPassword());
  expect(screen.getByText(PASSWORD_RULE)).toBeTruthy();

  await fireEvent.changeText(screen.getByLabelText("New password"), "Eight-ok");
  await fireEvent.changeText(screen.getByLabelText("Confirm new password"), "Eight-ok");
  await fireEvent.press(screen.getByText("Save password"));

  expect(await screen.findByText(refusal)).toBeTruthy();
  expect(screen.queryByText(PASSWORD_RULE)).toBeNull();
  expect(screen.queryByText("Could not reset password")).toBeNull();
  await fireEvent.changeText(screen.getByLabelText("New password"), "Different!");
  expect(screen.queryByText(refusal)).toBeNull();
  expect(screen.getByText(PASSWORD_RULE)).toBeTruthy();
});
