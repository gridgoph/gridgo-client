import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import CompleteProfileScreen from "@/app/complete-profile";
import { useInviteClaim } from "@/store/inviteClaim";
import { useSession } from "@/store/session";
import { holdLegalLibrary } from "@/test/legalGate";
import { renderScreen } from "@/test/renderScreen";

/*
 * Google's path to an account: Clerk is signed in, GRIDGO has no account yet,
 * so `GET /settings` answers 401 here too (QA 12 Dec 2026, B1). The Invite
 * code field and the hand-over must not wait on it.
 */

const CODE = "3F2A9C0B1D2E3F4A5B6C7D8E";


jest.mock("@clerk/expo", () => ({
  useAuth: () => ({ isSignedIn: true, isLoaded: true, getToken: jest.fn(async () => "clerk-jwt"), sessionId: null }),
  useUser: () => ({ isLoaded: true, user: { primaryEmailAddress: { emailAddress: "friend@example.test" } } }),
  useClerk: () => ({ setActive: jest.fn(async () => undefined), signOut: jest.fn(async () => undefined) }),
}));
jest.mock("expo-router", () => ({ Redirect: () => null }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getSettings: jest.fn() }));
jest.mock("@/lib/inviteHandover", () => ({
  ...jest.requireActual("@/lib/inviteHandover"),
  defaultHandoverReaders: { platform: "android", installReferrer: jest.fn(), clipboard: jest.fn() },
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const mockReaders = require("@/lib/inviteHandover").defaultHandoverReaders as { platform: string; installReferrer: jest.Mock; clipboard: jest.Mock };

beforeEach(() => {
  holdLegalLibrary();
  useSession.setState({ user: null, loading: false, error: null, source: null, pendingClerkProfile: true, justProvisioned: false });
  useInviteClaim.setState({ hydrated: true, code: "", source: null, handoverChecked: false, retry: null, notice: null });
  api.getSettings.mockReset().mockRejectedValue(new api.ApiError(401, { error: "unauthorized" }));
});

it("offers the Invite code filled in from the link before the account exists", async () => {
  mockReaders.installReferrer.mockResolvedValue(`code=${CODE}`);
  await renderScreen(<CompleteProfileScreen />);

  await waitFor(() => expect(screen.getByLabelText("Invite code").props.value).toBe(CODE));
  expect(screen.getByText("Filled in from your invite link.")).toBeTruthy();
  expect(api.getSettings).not.toHaveBeenCalled();
});

it("uses the final edited iPhone code for social enrollment and the installation claim", async () => {
  mockReaders.platform = "ios";
  mockReaders.clipboard.mockResolvedValueOnce("A".repeat(24));
  const user = { id: "new-client", role: "client", accountType: "individual" };
  const fetchMock = jest.spyOn(global, "fetch")
    .mockResolvedValueOnce({ ok: false, status: 401, text: async () => "{}" } as Response)
    .mockResolvedValue({ ok: true, status: 200, text: async () => JSON.stringify({ user }) } as Response);
  await renderScreen(<CompleteProfileScreen />);

  const field = await screen.findByLabelText("Invite code");
  await fireEvent(field, "focus");
  await waitFor(() => expect(field.props.value).toBe("A".repeat(24)));
  await fireEvent.changeText(field, CODE.toLowerCase());
  await fireEvent.press(screen.getByRole("radio", { name: "Yes" }));
  await fireEvent.press(screen.getByRole("checkbox", { name: "I agree to the Terms of Service and Privacy Notice" }));
  await fireEvent.press(screen.getByRole("button", { name: "Create my account" }));

  await waitFor(() => expect(useInviteClaim.getState().notice?.userId).toBe(user.id));
  const payload = (path: string) => {
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith(path));
    return JSON.parse(String(call?.[1]?.body));
  };
  expect(payload("/auth/clerk/activate")).toMatchObject({
    inviteCode: CODE,
    legalConsentVersion: 1,
    legalConsent: { accepted: true },
  });
  expect(payload("/me/invite-friend/claim")).toEqual({ code: CODE, installationId: expect.any(String) });
  expect(api.getSettings).not.toHaveBeenCalled();
});
