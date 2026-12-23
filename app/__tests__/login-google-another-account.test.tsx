import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import LoginScreen from "@/app/(auth)/login";
import type { User } from "@/lib/api";
import { useSession } from "@/store/session";

const mockMe = jest.fn();
const mappedClient: User = {
  id: "u-client",
  email: "client@gridgo.ph",
  name: "Ana Santos",
  role: "client",
  accountType: "individual",
};

const mockStartSSOFlow = jest.fn();
const mockSetActive = jest.fn();
const mockGetToken = jest.fn(
  async (_options?: { skipCache?: boolean }): Promise<string | null> => "clerk-jwt",
);
const mockSignOut = jest.fn(async () => undefined);

let mockIsSignedIn = false;
let mockSessionId: string | null = "sess_leftover";

jest.mock("@clerk/expo", () => ({
  useSignIn: () => ({
    signIn: {
      password: jest.fn(),
      finalize: jest.fn(),
      create: jest.fn(),
      resetPasswordEmailCode: {
        sendCode: jest.fn(),
        verifyCode: jest.fn(),
        submitPassword: jest.fn(),
      },
      status: "needs_first_factor",
    },
    fetchStatus: "idle",
  }),
  useAuth: () => ({
    isSignedIn: mockIsSignedIn,
    isLoaded: true,
    getToken: mockGetToken,
    sessionId: mockSessionId,
  }),
  useClerk: () => ({ setActive: mockSetActive, signOut: mockSignOut }),
}));

jest.mock("@clerk/expo/experimental", () => ({
  useSSO: () => ({ startSSOFlow: mockStartSSOFlow }),
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    me: (...args: unknown[]) => mockMe(...args),
    activateClerkClient: jest.fn(),
  };
});

jest.mock("@/components/auth/GoogleButton", () => {
  // Jest mock factories cannot use ESM imports; this is the same pattern as jest.setup.js.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable, Text } = require("react-native");
  return {
    GoogleButton: ({
      onPress,
      disabled,
    }: {
      onPress: () => void;
      disabled?: boolean;
    }) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Continue with Google"
        onPress={onPress}
        disabled={disabled}
      >
        <Text>Continue with Google</Text>
      </Pressable>
    ),
  };
});

jest.mock("expo-router", () => ({
  Redirect: () => null,
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  }),
}));

jest.mock("expo-router/react-navigation", () => ({
  ...jest.requireActual("expo-router/react-navigation"),
  usePreventRemove: jest.fn(),
}));

function renderInSafeArea(ui: ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 47, left: 0, right: 0, bottom: 34 },
        }}
      >
        {children}
      </SafeAreaProvider>
    ),
  });
}

// A client left "Could not connect" by choosing another account. The session
// still on the phone is the one they chose to leave. Its own file: a login
// attempt spends the rendered-screen budget (see login-google.test.tsx).
beforeEach(() => {
  mockIsSignedIn = true;
  mockSessionId = "sess_leftover";
  mockGetToken.mockReset().mockResolvedValue("clerk-jwt");
  mockSignOut.mockReset().mockResolvedValue(undefined);
  mockSetActive.mockReset().mockResolvedValue(undefined);
  mockMe.mockReset().mockResolvedValue(mappedClient);
  mockStartSSOFlow.mockReset().mockResolvedValue({ createdSessionId: null, authSessionResult: { type: "cancel" } });
  useSession.setState(useSession.getInitialState(), true);
  useSession.getState().chooseAnotherAccount();
});

it("signs the session they left out before Google starts, and never adopts it", async () => {
  await renderInSafeArea(<LoginScreen />);
  fireEvent.press(screen.getByLabelText("Continue with Google"));
  await waitFor(() => expect(mockStartSSOFlow).toHaveBeenCalled());
  expect(mockSignOut).toHaveBeenCalledTimes(1);
  expect(mockSignOut.mock.invocationCallOrder[0]).toBeLessThan(mockStartSSOFlow.mock.invocationCallOrder[0]);
  expect(mockMe).not.toHaveBeenCalled();
  expect(useSession.getState().user).toBeNull();
});

it("says so when that session cannot be signed out, and starts nothing", async () => {
  mockSignOut.mockRejectedValue(new Error("Clerk is unavailable"));
  await renderInSafeArea(<LoginScreen />);
  fireEvent.press(screen.getByLabelText("Continue with Google"));
  await waitFor(() => expect(screen.getByText(/could not sign you out\./i)).toBeTruthy());
  expect(mockStartSSOFlow).not.toHaveBeenCalled();
  expect(mockMe).not.toHaveBeenCalled();

  // The choice holds for the next tap too.
  fireEvent.press(screen.getByLabelText("Continue with Google"));
  await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(2));
  expect(mockMe).not.toHaveBeenCalled();
  expect(useSession.getState().user).toBeNull();
});

it("does not fall back to that session when Clerk says one is already live", async () => {
  mockIsSignedIn = false;
  mockStartSSOFlow.mockRejectedValue(new Error("You're already signed in."));
  await renderInSafeArea(<LoginScreen />);
  fireEvent.press(screen.getByLabelText("Continue with Google"));
  await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByText("Sign-in did not finish. Try again.")).toBeTruthy());
  expect(mockMe).not.toHaveBeenCalled();
  expect(useSession.getState().user).toBeNull();
});
