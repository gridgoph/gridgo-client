import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import AccountScreen from "@/app/(tabs)/account";
import { usePriorities } from "@/store/priorities";
import { useSession } from "@/store/session";

const mockPush = jest.fn();
const mockReplace = jest.fn();

jest.mock("@clerk/expo", () => ({
  useUser: () => ({ user: null, isLoaded: true }),
}));

jest.mock("expo-router", () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    replace: (...args: unknown[]) => mockReplace(...args),
  },
  useRouter: () => ({
    push: (...args: unknown[]) => mockPush(...args),
    replace: (...args: unknown[]) => mockReplace(...args),
    back: jest.fn(),
  }),
  // The real hook needs a navigation container. What matters to this screen is
  // that the callback runs while the screen is on show, which is what focus is.
  useFocusEffect: (effect: () => void | (() => void)) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, getAccount: jest.fn(), logout: jest.fn(async () => undefined) };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const CLIENT = {
  id: "u1",
  email: "ana@bautista.ph",
  name: "Ana Bautista",
  role: "client" as const,
  phone: "+639171234567",
  accountType: "individual" as const,
  version: 3,
};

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

/** Render, and let the focus re-read of `/me` land before anything is asserted. */
async function renderAccount() {
  await renderInSafeArea(<AccountScreen />);
  await waitFor(() => expect(api.getAccount).toHaveBeenCalled());
}

function signedIn(user: typeof CLIENT | Record<string, unknown> = CLIENT) {
  mockPush.mockClear();
  mockReplace.mockClear();
  api.getAccount.mockReset();
  api.getAccount.mockResolvedValue(user);
  usePriorities.setState({ ranking: null, loaded: true, loading: false, error: null });
  useSession.setState({
    user: user as typeof CLIENT,
    source: "clerk",
    loading: false,
    error: null,
    signingOut: false,
  });
}

/*
  Its own file — see the note in `account.test.tsx`. The confirmed sign-out
  drives an async logout into the session store, so it goes last.
*/
describe("signing out", () => {
  beforeEach(() => signedIn());

  it("asks first, and backing out keeps the session", async () => {
    await renderAccount();

    await fireEvent.press(screen.getByText("Sign out"));

    // The question names the phone and what is lost, not "Are you sure?".
    expect(await screen.findByText("Sign out of GRIDGO on this phone?")).toBeTruthy();

    await fireEvent.press(screen.getByText("Stay signed in"));
    await waitFor(() =>
      expect(screen.queryByText("Sign out of GRIDGO on this phone?")).toBeNull(),
    );
    expect(useSession.getState().user).not.toBeNull();
  });

  it("only signs out once the client has answered the question", async () => {
    await renderAccount();

    await fireEvent.press(screen.getByText("Sign out"));
    await screen.findByText("Sign out of GRIDGO on this phone?");
    const dialog = within(screen.getByTestId("confirmation-dialog"));
    await fireEvent.press(dialog.getByRole("button", { name: "Sign out" }));

    await waitFor(() => expect(useSession.getState().user).toBeNull());
    expect(mockReplace).toHaveBeenCalledWith("/(auth)/welcome");
    expect(useSession.getState().signingOut).toBe(true);
    expect(useSession.getState().sessionWait).toBe("out");
  });
});
