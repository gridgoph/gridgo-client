import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import WelcomeScreen from "@/app/(auth)/welcome";

jest.mock("expo-router", () => ({
  Redirect: () => null,
  useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]),
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock("@/components/AuthLandingRedirect", () => ({
  AuthLandingRedirect: () => null,
  useAuthLanding: () => ({ kind: "signed_out" }),
}));

/**
 * Android QA, 18 Dec, at the largest text: the buttons read "Sign" and "Already have
 * an", the headline was cut and the wordmark clipped. Jest has no text layout, so this
 * pins the rules that stop each: buttons grow with a wrapped label from a 44pt floor,
 * the poster headline starts bigger, so it stops growing at 1.3x, and the wordmark keeps its drawn size.
 */
describe("Welcome at large text", () => {
  it("lets every part fit", async () => {
    await render(
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: 320, height: 568 }, insets: { top: 24, left: 0, right: 0, bottom: 24 } }}
      >
        <WelcomeScreen />
      </SafeAreaProvider>,
    );

    for (const name of ["Sign Up", "Already have an account"]) {
      const button = await screen.findByRole("button", { name });
      const style = StyleSheet.flatten(button.props.style);
      expect(style.minHeight).toBe(44);
      expect(style.height).toBe("auto");
      expect(String(screen.getByText(name).props.className)).toContain("shrink");
      // The label spans the button rather than a box as wide as Android measured it.
      expect(String(screen.getByText(name).props.className)).toContain("grow");
    }

    expect(screen.getByRole("header").props.maxFontSizeMultiplier).toBe(1.3);
    expect(StyleSheet.flatten(screen.getByRole("header").props.style).fontSize).toBeGreaterThanOrEqual(32);
    expect(String(screen.getByRole("header").props.className)).toContain("w-full");

    expect(screen.getByText(/^GRID/).props.allowFontScaling).toBe(false);
    expect(screen.getByText("GO").props.allowFontScaling).toBe(false);
  });
});
