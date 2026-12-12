import { screen } from "@testing-library/react-native";

import SignupScreen from "@/app/(auth)/signup";
import { useInviteClaim } from "@/store/inviteClaim";
import { usePlatformSettings } from "@/store/platformSettings";
import { useSession } from "@/store/session";
import { useSignupFlow } from "@/store/signupFlow";
import { holdLegalLibrary } from "@/test/legalGate";
import { renderScreen } from "@/test/renderScreen";

/* Sign-up's optional Invite code (gridgo-api#596). No presses: the claim itself is store/__tests__/inviteClaim.test.ts. */

const CODE = "3F2A9C0B1D2E3F4A5B6C7D8E";

jest.mock("@clerk/expo", () => ({
  useSignUp: () => ({ signUp: { status: "missing_requirements" }, fetchStatus: "idle" }),
  useAuth: () => ({ isSignedIn: false, isLoaded: true, getToken: jest.fn(async () => null), sessionId: null }),
  useClerk: () => ({ setActive: jest.fn(), signOut: jest.fn() }),
}));
jest.mock("expo-router", () => ({
  Redirect: () => null,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }),
}));
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getSettings: jest.fn() }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

beforeEach(() => {
  useSignupFlow.getState().reset();
  holdLegalLibrary();
  useSession.setState({ user: null, loading: false, error: null, source: null, pendingClerkProfile: false, justProvisioned: false });
  // The hand-over is its own test; here the field already holds what it found.
  useInviteClaim.setState({ hydrated: true, code: "", source: null, handoverChecked: true, retry: null, notice: null });
  usePlatformSettings.setState({ settings: null });
  api.getSettings.mockReset();
});

it("offers the optional field, filled in from the invite link, while GRIDGO runs Invite a friend", async () => {
  useInviteClaim.setState({ code: CODE, source: "link" });
  api.getSettings.mockResolvedValue({ inviteFriend: { enabled: true } });
  await renderScreen(<SignupScreen />);

  const field = await screen.findByLabelText("Invite code");
  expect(field.props.value).toBe(CODE);
  expect(screen.getByText("Optional")).toBeTruthy();
  expect(screen.getByText("Filled in from your invite link.")).toBeTruthy();
});

it("offers an empty field to type into when no code came with the link", async () => {
  api.getSettings.mockResolvedValue({ inviteFriend: { enabled: true } });
  await renderScreen(<SignupScreen />);

  expect((await screen.findByLabelText("Invite code")).props.value).toBe("");
  expect(screen.getByText("From the friend who shared GRIDGO with you. You can paste their link.")).toBeTruthy();
});

it.each([
  ["the switch is off", () => api.getSettings.mockResolvedValue({ inviteFriend: { enabled: false } })],
  ["GRIDGO is older", () => api.getSettings.mockResolvedValue({})],
  ["settings cannot be read", () => api.getSettings.mockRejectedValue(new Error("offline"))],
])("draws no field when %s", async (_label, arrange) => {
  arrange();
  await renderScreen(<SignupScreen />);
  expect(await screen.findByText("Create Account")).toBeTruthy();
  await Promise.resolve();
  expect(screen.queryByLabelText("Invite code")).toBeNull();
});
