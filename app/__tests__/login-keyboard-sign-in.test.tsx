import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { Platform } from "react-native";
import { useKeyboardState } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import LoginScreen from "@/app/(auth)/login";
import type { User } from "@/lib/api";
import { useLoginFlow } from "@/store/loginFlow";
import { useSession } from "@/store/session";

const mappedClient: User = {
  id: "u-client",
  email: "markdavidprado@gmail.com",
  name: "Mark David Prado",
  role: "client",
  accountType: "individual",
};

const mockMe = jest.fn();
const mockPassword = jest.fn();
const mockFinalize = jest.fn();
const mockGetToken = jest.fn(async (): Promise<string | null> => "clerk-jwt");
const mockSetActive = jest.fn(async () => undefined);
const mockSignOut = jest.fn(async () => undefined);

let mockFetchStatus = "idle";
let mockSignInPresent = true;

jest.mock("@clerk/expo", () => ({
  useSignIn: () => ({
    signIn: mockSignInPresent
      ? {
          password: (...args: unknown[]) => mockPassword(...args),
          finalize: (...args: unknown[]) => mockFinalize(...args),
          create: jest.fn(),
          resetPasswordEmailCode: {
            sendCode: jest.fn(),
            verifyCode: jest.fn(),
            submitPassword: jest.fn(),
          },
          get status() {
            return "complete";
          },
        }
      : undefined,
    fetchStatus: mockFetchStatus,
  }),
  useAuth: () => ({
    isSignedIn: false,
    isLoaded: true,
    getToken: mockGetToken,
    sessionId: null,
  }),
  useClerk: () => ({ setActive: mockSetActive, signOut: mockSignOut }),
}));

jest.mock("@clerk/expo/experimental", () => ({
  useSSO: () => ({ startSSOFlow: jest.fn() }),
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    me: (...args: unknown[]) => mockMe(...args),
    activateClerkClient: jest.fn(),
    setTokenProvider: jest.fn(),
  };
});

jest.mock("@/components/auth/GoogleButton", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable, Text } = require("react-native");
  return {
    GoogleButton: ({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) => (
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

beforeEach(() => {
  mockFetchStatus = "idle";
  mockSignInPresent = true;
  mockGetToken.mockReset().mockResolvedValue("clerk-jwt");
  mockPassword.mockReset().mockResolvedValue({ error: null });
  mockFinalize.mockReset().mockResolvedValue({ error: null });
  mockSetActive.mockReset().mockResolvedValue(undefined);
  mockSignOut.mockReset().mockResolvedValue(undefined);
  mockMe.mockReset().mockResolvedValue(mappedClient);
  useLoginFlow.getState().reset();
  useSession.setState({
    user: null,
    source: null,
    loading: false,
    error: null,
    pendingClerkProfile: false,
    justProvisioned: false,
    signingOut: false,
    clerkSyncNonce: 0,
  });
});

// Each test that opens the keyboard puts the closed keyboard back afterwards.
const closedKeyboard = jest.mocked(useKeyboardState).getMockImplementation();
afterEach(() => {
  if (closedKeyboard) jest.mocked(useKeyboardState).mockImplementation(closedKeyboard);
});

type Node = { props: Record<string, unknown>; parent: Node | null };

/** The nearest view above `node` that reports its layout. */
function laidOut(node: Node): Node {
  let at: Node | null = node.parent;
  while (at && typeof at.props.onLayout !== "function") at = at.parent;
  if (!at) throw new Error("no onLayout above this node");
  return at;
}

function layout(node: Node, y: number, height: number) {
  return fireEvent(node as never, "layout", { nativeEvent: { layout: { x: 0, y, width: 358, height } } });
}

/**
 * Android QA, 18 Dec: with the password focused and Gboard open, Sign In sat under
 * the keyboard and could be reached only after closing it. The form now keeps the
 * caret far enough above the keyboard that Sign In shows with it.
 */
describe("Sign In above the keyboard", () => {
  it("keeps room under the password for Sign In while it is typed", async () => {
    (useKeyboardState as jest.Mock).mockImplementation((select?: (state: object) => unknown) => {
      const state = { isVisible: true, height: 300 };
      return select ? select(state) : state;
    });
    await renderInSafeArea(<LoginScreen />);
    const password = screen.getByLabelText("Password") as unknown as Node;
    const passwordBox = laidOut(password);
    await layout(laidOut(passwordBox), 100, 200); // the fields block
    await layout(passwordBox, 80, 70); // password: 180..250 in the form
    await layout(laidOut(screen.getByRole("button", { name: "Sign In" }) as unknown as Node), 350, 44);

    await fireEvent(screen.getByLabelText("Password"), "focus");

    let scroll: Node | null = password;
    while (scroll && scroll.props.bottomOffset === undefined) scroll = scroll.parent;
    // Sign In's bottom (394) less the field's bottom (250), plus where the caret ends
    // inside the field, plus the 12pt gap.
    await waitFor(() => expect(scroll?.props.bottomOffset).toBe(144 + (Platform.OS === "ios" ? 16 : 4) + 12));
  });
});
