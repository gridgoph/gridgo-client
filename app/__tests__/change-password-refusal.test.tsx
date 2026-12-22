import { fireEvent, screen } from "@testing-library/react-native";

import ChangePasswordScreen from "@/app/change-password";
import { PASSWORD_WRONG_CURRENT } from "@/lib/clerkIdentity";
import { PASSWORD_RULE } from "@/lib/signup";
import { renderScreen } from "@/test/renderScreen";

const mockUpdatePassword = jest.fn();
jest.mock("@clerk/expo", () => ({
  useUser: () => ({ user: { passwordEnabled: true, updatePassword: mockUpdatePassword }, isLoaded: true }),
}));
jest.mock("expo-router", () => ({ router: {} }));

async function submitChange() {
  await renderScreen(<ChangePasswordScreen />);
  await fireEvent.changeText(screen.getByLabelText("Current password"), "old");
  await fireEvent.changeText(screen.getByLabelText("New password"), "Eight-ok");
  await fireEvent.changeText(screen.getByLabelText("Confirm new password"), "Eight-ok");
  await fireEvent.press(screen.getByText("Change password"));
}

it("keeps the new password hint when Clerk also refuses the current password", async () => {
  mockUpdatePassword.mockRejectedValueOnce({
    errors: [
      { code: "form_password_pwned" },
      { code: "form_password_validation_failed", meta: { paramName: "password" } },
    ],
  });
  await submitChange();
  expect(await screen.findByText(PASSWORD_WRONG_CURRENT)).toBeTruthy();
  expect(screen.queryByText("Forgot it? Sign out and choose “Forgot password”.")).toBeNull();
  expect(screen.getByText(PASSWORD_RULE)).toBeTruthy();
});

it("replaces the new password hint with Clerk's refusal until the password changes", async () => {
  const message = "This password has been found in a breach.";
  mockUpdatePassword.mockRejectedValueOnce({ errors: [{ code: "form_password_pwned", message }] });
  await submitChange();

  expect(await screen.findByText(message)).toBeTruthy();
  expect(screen.queryByText(PASSWORD_RULE)).toBeNull();
  expect(screen.queryByText("Not changed")).toBeNull();
  await fireEvent.changeText(screen.getByLabelText("New password"), "Different!");
  expect(screen.queryByText(message)).toBeNull();
  expect(screen.getByText(PASSWORD_RULE)).toBeTruthy();
});
