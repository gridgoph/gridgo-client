import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import SettingsScreen from "@/app/settings";
import { useThemeStore } from "@/store/theme";

const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
  },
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

describe("SettingsScreen", () => {
  beforeEach(() => {
    mockPush.mockClear();
    useThemeStore.setState({ preference: "system", hydrated: true });
  });

  it("opens onboarding with returnTo=settings", async () => {
    await renderInSafeArea(<SettingsScreen />);

    expect(screen.getByLabelText("Appearance")).toBeTruthy();
    expect(screen.getByText("Replay introduction")).toBeTruthy();

    await fireEvent.press(screen.getByText("Replay introduction"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/onboarding",
      params: { returnTo: "settings" },
    });
  });

  it("shows the same appearance choices with System selected", async () => {
    await renderInSafeArea(<SettingsScreen />);
    await fireEvent.press(screen.getByLabelText("Appearance"));
    expect(screen.getByLabelText("System theme")).toBeChecked();
    expect(screen.getByLabelText("Light theme")).toBeTruthy();
    expect(screen.getByLabelText("Dark theme")).toBeTruthy();
  });

  it("opens What's new from its own row", async () => {
    await renderInSafeArea(<SettingsScreen />);

    expect(screen.getByText("Release notes for every version")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("What's new"));
    expect(mockPush).toHaveBeenCalledWith("/whats-new");
  });
});
