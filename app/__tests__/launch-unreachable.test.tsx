import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import Index from "@/app/index";
import { CONNECTION_ERROR_MESSAGE } from "@/lib/connectionError";
import { useCart } from "@/store/cart";
import { useSession } from "@/store/session";

const mockRedirect = jest.fn();
const mockSignOut = jest.fn();
jest.mock("@clerk/expo", () => ({ useAuth: () => ({ isSignedIn: true }), useClerk: () => ({ signOut: mockSignOut }) }));
jest.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => { mockRedirect(href); return null; },
}));

it("says GRIDGO cannot be reached and retries the same session without signing out", async () => {
  const basketReset = jest.spyOn(useCart.getState(), "reset");
  const logout = jest.spyOn(useSession.getState(), "logout");
  useSession.getState().loseConnection(CONNECTION_ERROR_MESSAGE);
  await render(<Index />, {
    wrapper: ({ children }) => (
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
        {children}
      </SafeAreaProvider>
    ),
  });

  expect(screen.getByText(CONNECTION_ERROR_MESSAGE)).toBeOnTheScreen();
  expect(screen.queryByText(/sign out/i)).toBeNull();
  expect(mockRedirect).not.toHaveBeenCalled();

  const nonce = useSession.getState().clerkSyncNonce;
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(useSession.getState().clerkSyncNonce).toBe(nonce + 1);
  // The message stays up until GRIDGO answers.
  expect(screen.getByText(CONNECTION_ERROR_MESSAGE)).toBeOnTheScreen();

  await act(async () => { useSession.setState({ reconnecting: true }); });
  expect(screen.getByRole("button", { name: "Trying again…" })).toBeDisabled();
  await act(async () => { useSession.setState({ reconnecting: false }); });

  await fireEvent.press(screen.getByRole("button", { name: "Use another account" }));
  expect(mockRedirect).toHaveBeenLastCalledWith("/(auth)/welcome");
  expect(logout).not.toHaveBeenCalled();
  expect(mockSignOut).not.toHaveBeenCalled();
  expect(basketReset).not.toHaveBeenCalled();
});
