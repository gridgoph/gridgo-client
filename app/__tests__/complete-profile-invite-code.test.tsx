import { screen, waitFor } from "@testing-library/react-native";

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
