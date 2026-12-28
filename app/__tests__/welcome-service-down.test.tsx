import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import WelcomeScreen from "@/app/(auth)/welcome";
import { CONNECTION_ERROR_MESSAGE } from "@/lib/connectionError";
import { useSession } from "@/store/session";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  Redirect: () => null,
  useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]),
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("@/components/AuthLandingRedirect", () => ({
  AuthLandingRedirect: () => null,
  useAuthLanding: () => ({ kind: "signed_out" }),
}));

it("offers a retry on Welcome and keeps its own actions", async () => {
  useSession.setState({ signInServiceDown: true });
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 740 }, insets: { top: 24, left: 0, right: 0, bottom: 48 } }}>
      <WelcomeScreen />
    </SafeAreaProvider>,
  );
  expect(screen.getByText(CONNECTION_ERROR_MESSAGE)).toBeOnTheScreen();
  const nonce = useSession.getState().clerkSyncNonce;
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(useSession.getState().clerkSyncNonce).toBe(nonce + 1);
  await fireEvent.press(screen.getByRole("button", { name: "Sign Up" }));
  expect(mockPush).toHaveBeenCalledWith("/(auth)/signup");
});
