import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { createPrivacyRequest } from "@/lib/api";
import DeleteAccountScreen from "@/app/delete-account";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: jest.fn() } }));
jest.mock("@/lib/api", () => ({ createPrivacyRequest: jest.fn() }));

const mockStart = jest.fn(async () => ({
  status: "needs_first_factor",
  supportedFirstFactors: [{ strategy: "email_code", emailAddressId: "idn_1", safeIdentifier: "c***@example.com" }],
}));
const mockPrepare = jest.fn(async () => ({ status: "needs_first_factor" }));

jest.mock("@clerk/expo", () => ({
  useUser: () => ({
    isLoaded: true,
    // Signed up with Google: Clerk holds no password for this account.
    user: { passwordEnabled: false, primaryEmailAddress: { emailAddress: "client@example.com" } },
  }),
  useSession: () => ({
    session: {
      startVerification: mockStart,
      prepareFirstFactorVerification: mockPrepare,
      attemptFirstFactorVerification: jest.fn(),
    },
  }),
}));

const send = createPrivacyRequest as jest.Mock;

it("asks a Google-only account for an emailed code instead of a password it never set", async () => {
  await renderScreen(<DeleteAccountScreen />);

  expect(screen.queryByLabelText("Your password")).toBeNull();
  expect(screen.getByText(/send a 6-digit code/)).toBeTruthy();
  expect(screen.queryByText(/Google/)).toBeNull();
  // Nothing to delete with yet: the only action is to get the code.
  expect(screen.queryByRole("button", { name: "Delete my account" })).toBeNull();

  await fireEvent.press(screen.getByRole("button", { name: "Email me a code" }));

  await waitFor(() => expect(screen.getByLabelText("Code from the email")).toBeTruthy());
  expect(mockPrepare).toHaveBeenCalledWith({ strategy: "email_code", emailAddressId: "idn_1" });
  expect(screen.getByText("Sent to c***@example.com.")).toBeTruthy();
  const button = () => screen.getByRole("button", { name: "Delete my account" });
  expect(button()).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Code from the email"), "123456");
  expect(button()).toBeEnabled();
  expect(screen.getByLabelText("Code from the email").props.onSubmitEditing).toBeUndefined();
  expect(send).not.toHaveBeenCalled();
});
