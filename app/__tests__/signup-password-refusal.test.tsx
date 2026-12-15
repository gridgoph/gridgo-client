import { fireEvent, screen } from "@testing-library/react-native";

import SignupScreen from "@/app/(auth)/signup";
import { PASSWORD_RULE } from "@/lib/signup";
import { useSignupFlow } from "@/store/signupFlow";
import { holdLegalLibrary } from "@/test/legalGate";
import { renderScreen } from "@/test/renderScreen";

const mockPassword = jest.fn();
jest.mock("@clerk/expo", () => ({
  useSignUp: () => ({ signUp: { password: mockPassword }, fetchStatus: "idle" }),
  useAuth: () => ({ isLoaded: true, isSignedIn: false }),
  useClerk: () => ({}),
}));
jest.mock("expo-router", () => ({ useRouter: () => ({}), Redirect: () => null }));
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));
jest.mock("@/components/auth/ProviderButtons", () => ({ ProviderButtons: () => null }));

it("shows Clerk's password refusal in place of the rule and clears it on retry", async () => {
  const message = "This password has been found in a breach.";
  mockPassword
    .mockResolvedValueOnce({ error: { errors: [{ code: "form_password_pwned", message }] } })
    .mockResolvedValueOnce({ error: new Error("Too many requests. Try again later.") });
  holdLegalLibrary();
  useSignupFlow.getState().setConsent({ agreed: true, adult: true, guardian: false, marketing: false });
  await renderScreen(<SignupScreen />);
  await fireEvent.changeText(screen.getByLabelText("Full name"), "Test Client");
  await fireEvent.changeText(screen.getByLabelText("Email"), "client@example.test");
  await fireEvent.changeText(screen.getByLabelText("Password"), "Eight-ok");
  await fireEvent.changeText(screen.getByLabelText("Confirm password"), "Eight-ok");
  await fireEvent.press(screen.getByRole("button", { name: "Sign Up" }));

  expect(await screen.findByText(message)).toBeTruthy();
  expect(screen.queryByText(PASSWORD_RULE)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Sign Up" }));
  expect(await screen.findByText("Too many requests. Try again later.")).toBeTruthy();
  expect(screen.queryByText(message)).toBeNull();
  expect(screen.getByText(PASSWORD_RULE)).toBeTruthy();
});
