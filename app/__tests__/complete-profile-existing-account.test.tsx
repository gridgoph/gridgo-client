import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import CompleteProfileScreen from "@/app/complete-profile";
import * as api from "@/lib/api";
import { useInviteClaim } from "@/store/inviteClaim";
import { useSession } from "@/store/session";
import { holdLegalLibrary } from "@/test/legalGate";
import { renderScreen } from "@/test/renderScreen";

/*
 * Review F2: an account GRIDGO already had (its profile merely incomplete) is
 * not a new account, so finishing its profile never sends an invite code.
 */

jest.mock("@clerk/expo", () => ({
  useAuth: () => ({ isSignedIn: true, isLoaded: true, getToken: jest.fn(async () => "clerk-jwt"), sessionId: null }),
  useUser: () => ({ isLoaded: true, user: { primaryEmailAddress: { emailAddress: "client@example.test" } } }),
  useClerk: () => ({ setActive: jest.fn(async () => undefined), signOut: jest.fn(async () => undefined) }),
}));
jest.mock("expo-router", () => ({ Redirect: () => null }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), claimInviteFriend: jest.fn() }));
jest.mock("@/lib/clerkSessionBridge", () => ({ ...jest.requireActual("@/lib/clerkSessionBridge"), bridgeClerkToGridgo: jest.fn() }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const bridge = require("@/lib/clerkSessionBridge").bridgeClerkToGridgo as jest.Mock;

const existing: api.User = { id: "usr_existing", email: "client@example.test", name: "Client", role: "client" };

it("adopts an existing account as not new, so no invite code is sent", async () => {
  holdLegalLibrary();
  useSession.setState({ user: existing, loading: false, error: null, source: "clerk", pendingClerkProfile: false, justProvisioned: false });
  useInviteClaim.setState({ hydrated: true, code: "3F2A9C0B1D2E3F4A5B6C7D8E", source: "typed", handoverChecked: true, retry: null, notice: null });
  bridge.mockResolvedValue({ kind: "adopt", user: { ...existing, accountType: "individual" }, provisioned: false });
  await renderScreen(<CompleteProfileScreen />);

  await fireEvent.press(await screen.findByRole("button", { name: "Continue" }));
  await waitFor(() => expect(useSession.getState().user?.accountType).toBe("individual"));
  expect(bridge.mock.calls[0][0].activate).toBe(api.activateClerkClient);
  expect(useSession.getState().justProvisioned).toBe(false);
  expect(api.claimInviteFriend).not.toHaveBeenCalled();
});
