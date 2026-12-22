import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { createPrivacyRequest } from "@/lib/api";
import DeleteAccountScreen from "@/app/delete-account";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: jest.fn() } }));
jest.mock("@/lib/api", () => ({ createPrivacyRequest: jest.fn() }));

const mockStart = jest.fn(async () => ({ status: "needs_first_factor", supportedFirstFactors: [{ strategy: "password" }] }));
const mockAttempt = jest.fn(async () => ({ status: "complete" }));
const mockPrepare = jest.fn();

jest.mock("@clerk/expo", () => ({
  useUser: () => ({
    isLoaded: true,
    user: { passwordEnabled: true, primaryEmailAddress: { emailAddress: "client@example.com" } },
  }),
  useSession: () => ({
    session: {
      startVerification: mockStart,
      prepareFirstFactorVerification: mockPrepare,
      attemptFirstFactorVerification: mockAttempt,
    },
  }),
}));

const send = createPrivacyRequest as jest.Mock;

/**
 * The whole point of the screen: the request goes out only after Clerk has
 * re-checked the password typed here. One test per file (see AGENTS.md).
 */
it("checks the typed password with the sign-in, then sends one deletion request", async () => {
  send.mockResolvedValue({ id: "prq_1", kind: "deletion", status: "pending", requestedAt: "2026-10-09T02:00:00.000Z", dueAt: "2026-10-24T02:00:00.000Z" });
  await renderScreen(<DeleteAccountScreen />);

  expect(screen.getByText("Confirm your identity")).toBeTruthy();
  expect(send).not.toHaveBeenCalled();

  expect(screen.getByRole("button", { name: "Delete my account" })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Your password"), "secret-pass");
  await waitFor(() => expect(screen.getByLabelText("Your password").props.value).toBe("secret-pass"));

  expect(screen.getByLabelText("Your password").props.onSubmitEditing).toBeUndefined();
  await fireEvent.press(screen.getByRole("button", { name: "Delete my account" }));

  await waitFor(() => expect(screen.getByText("Request sent")).toBeTruthy());
  expect(mockStart).toHaveBeenCalledWith({ level: "first_factor" });
  expect(mockAttempt).toHaveBeenCalledWith({ strategy: "password", password: "secret-pass" });
  expect(send).toHaveBeenCalledTimes(1);
  expect(mockAttempt.mock.invocationCallOrder[0]).toBeLessThan(send.mock.invocationCallOrder[0]);
  expect(screen.getByText("GRIDGO will answer by 24 Oct 2026.")).toBeTruthy();
  expect(send).toHaveBeenCalledWith("deletion");
});
