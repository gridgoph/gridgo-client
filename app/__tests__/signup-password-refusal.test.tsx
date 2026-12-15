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

it("clears a password refusal on retry and prioritizes a duplicate email over a breach", async () => {
  const message = "This password has been found in a breach.";
  const breach = { code: "form_password_pwned", message };
  const duplicate = {
    code: "form_identifier_exists",
    longMessage: "That email address is already registered. Sign in instead.",
  };
  mockPassword
    .mockResolvedValueOnce({ error: { errors: [breach] } })
    .mockResolvedValueOnce({ error: { errors: [breach, duplicate] } })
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
  expect(await screen.findByText(duplicate.longMessage)).toBeTruthy();
  expect(screen.getByText("Could not create account")).toBeTruthy();
  expect(screen.queryByText(message)).toBeNull();
  expect(screen.getByText(PASSWORD_RULE)).toBeTruthy();

  await fireEvent.press(screen.getByRole("button", { name: "Sign Up" }));
  expect(await screen.findByText("Too many requests. Try again later.")).toBeTruthy();
  expect(screen.queryByText(message)).toBeNull();
  expect(screen.getByText(PASSWORD_RULE)).toBeTruthy();
});
