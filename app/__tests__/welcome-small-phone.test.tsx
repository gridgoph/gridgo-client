import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import WelcomeScreen from "@/app/(auth)/welcome";
import { markSignupPending } from "@/store/signupFlow";

jest.mock("expo-router", () => ({
  Redirect: () => null,
  useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]),
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock("@/components/AuthLandingRedirect", () => ({
  AuthLandingRedirect: () => null,
  useAuthLanding: () => ({ kind: "signed_out" }),
}));

// A 360x740 phone (production phone test, 2 Dec): the fixed square picture
// pushed Sign Up and "Already have an account" below the fold. Jest has no
// layout engine, so this pins the rule that makes them fit: the picture is
// the one thing that gives way, and it has no fixed shape of its own.
describe("Welcome on a small phone", () => {
  it.each([
    [false, "Sign Up"],
    [true, "Finish signing up"],
  ] as const)("shows the right actions when interrupted is %s", async (pending, label) => {
    markSignupPending(pending);
    await render(
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 740 }, insets: { top: 24, left: 0, right: 0, bottom: 48 } }}
      >
        <WelcomeScreen />
      </SafeAreaProvider>,
    );

    const picture = StyleSheet.flatten(screen.getByTestId("welcome-illustration").props.style);
    expect(picture.flex).toBe(1);
    expect(picture.aspectRatio).toBeUndefined();
    expect(picture.minHeight).toBeLessThanOrEqual(160);
    expect(await screen.findByRole("button", { name: label })).toBeTruthy();
    expect(screen.getByText("Already have an account")).toBeTruthy();
    // UX review C-27: the subline says what a student or small shop does here.
    expect(screen.getByText("Send a file and find a printer that fits your deadline and budget.")).toBeTruthy();
  });
});
