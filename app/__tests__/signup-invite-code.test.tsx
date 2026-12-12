import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import SignupScreen from "@/app/(auth)/signup";
import { useInviteClaim } from "@/store/inviteClaim";
import { usePlatformSettings } from "@/store/platformSettings";
import { useSession } from "@/store/session";
import { useSignupFlow } from "@/store/signupFlow";
import { holdLegalLibrary } from "@/test/legalGate";
import { renderScreen } from "@/test/renderScreen";

/*
 * Sign-up's optional Invite code (gridgo-api#596). Signed out, `GET /settings`
 * answers 401, so the field and the link hand-over must not wait on it (QA
 * 12 Dec 2026, B1). No presses: the claim itself is store/__tests__/inviteClaim*.test.ts.
 */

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
jest.mock("@/lib/inviteHandover", () => ({
  ...jest.requireActual("@/lib/inviteHandover"),
  defaultHandoverReaders: { platform: "web", installReferrer: jest.fn(), clipboard: jest.fn() },
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const mockReaders = require("@/lib/inviteHandover").defaultHandoverReaders as { platform: string; installReferrer: jest.Mock; clipboard: jest.Mock };

beforeEach(() => {
  useSignupFlow.getState().reset();
  holdLegalLibrary();
  useSession.setState({ user: null, loading: false, error: null, source: null, pendingClerkProfile: false, justProvisioned: false });
  useInviteClaim.setState({ hydrated: true, code: "", source: null, handoverChecked: false, retry: null, notice: null });
  usePlatformSettings.setState({ settings: null });
  api.getSettings.mockReset();
  // What a signed-out GRIDGO answers.
  api.getSettings.mockRejectedValue(new api.ApiError(401, { error: "unauthorized" }));
  mockReaders.platform = "web";
  mockReaders.installReferrer.mockReset().mockResolvedValue(null);
  mockReaders.clipboard.mockReset().mockResolvedValue(null);
});

it("offers the optional, empty field to a signed-out person, without reading settings", async () => {
  await renderScreen(<SignupScreen />);

  const field = await screen.findByLabelText("Invite code");
  expect(field.props.value).toBe("");
  expect(screen.getByText("Optional")).toBeTruthy();
  expect(screen.getByText("From the friend who shared GRIDGO with you. You can paste their link.")).toBeTruthy();
  await waitFor(() => expect(useInviteClaim.getState().handoverChecked).toBe(true));
  expect(api.getSettings).not.toHaveBeenCalled();
});

it("fills the field in from the Android install referrer as soon as it appears", async () => {
  mockReaders.platform = "android";
  mockReaders.installReferrer.mockResolvedValue(`code=${CODE}&utm_source=google-play&utm_medium=organic`);
  await renderScreen(<SignupScreen />);

  await waitFor(() => expect(screen.getByLabelText("Invite code").props.value).toBe(CODE));
  expect(screen.getByText("Filled in from your invite link.")).toBeTruthy();
  expect(useInviteClaim.getState().source).toBe("link");
});

// Review F1: reading an iPhone's clipboard shows iOS's paste prompt, so it
// waits for the person to tap the field — never to everyone who signs up.
it("never reads an iPhone's clipboard just because sign-up opened", async () => {
  mockReaders.platform = "ios";
  mockReaders.clipboard.mockResolvedValue(CODE);
  await renderScreen(<SignupScreen />);

  expect((await screen.findByLabelText("Invite code")).props.value).toBe("");
  await Promise.resolve();
  expect(mockReaders.clipboard).not.toHaveBeenCalled();
  expect(useInviteClaim.getState().handoverChecked).toBe(false);
});

it.each([
  ["an iPhone's copied code", CODE.toLowerCase()],
  ["an iPhone's copied invite link", `https://gridgo.talasora.com/invite?code=${CODE}`],
])("fills the field in from %s when the field is tapped", async (_label, clipboard) => {
  mockReaders.platform = "ios";
  mockReaders.clipboard.mockResolvedValue(clipboard);
  await renderScreen(<SignupScreen />);

  fireEvent(await screen.findByLabelText("Invite code"), "focus");
  await waitFor(() => expect(screen.getByLabelText("Invite code").props.value).toBe(CODE));
  expect(screen.getByText("Filled in from your invite link.")).toBeTruthy();
  expect(mockReaders.clipboard).toHaveBeenCalledTimes(1);
});

it("reads the hand-over once per installation", async () => {
  useInviteClaim.setState({ handoverChecked: true });
  mockReaders.platform = "android";
  mockReaders.installReferrer.mockResolvedValue(`code=${CODE}`);
  await renderScreen(<SignupScreen />);

  expect((await screen.findByLabelText("Invite code")).props.value).toBe("");
  expect(mockReaders.installReferrer).not.toHaveBeenCalled();
});

// Two events: last in this file.
it("reads an iPhone's clipboard once, however often the field is tapped", async () => {
  mockReaders.platform = "ios";
  mockReaders.clipboard.mockResolvedValue("lunch at noon");
  await renderScreen(<SignupScreen />);

  const field = await screen.findByLabelText("Invite code");
  fireEvent(field, "focus");
  await waitFor(() => expect(useInviteClaim.getState().handoverChecked).toBe(true));
  fireEvent(field, "focus");
  await Promise.resolve();
  expect(mockReaders.clipboard).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText("Invite code").props.value).toBe("");
});
