import { fireEvent, render, screen } from "@testing-library/react-native";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import OnboardingScreen from "@/app/onboarding";
import * as api from "@/lib/api";
import { onboardingSteps } from "@/data/onboarding";
import { usePriorities } from "@/store/priorities";

const mockReplace = jest.fn();
const mockDismissTo = jest.fn();
const mockBack = jest.fn();
const mockCanGoBack = jest.fn(() => false);
let mockParams: { returnTo?: string | string[] } = {};

jest.mock("expo-router", () => ({
  router: {
    replace: (...args: unknown[]) => mockReplace(...args),
    dismissTo: (...args: unknown[]) => mockDismissTo(...args),
    back: (...args: unknown[]) => mockBack(...args),
    canGoBack: () => mockCanGoBack(),
  },
  useLocalSearchParams: () => mockParams,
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

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  savePreferences: jest.fn(),
}));

describe("OnboardingScreen", () => {
  beforeEach(() => {
    mockReplace.mockClear();
    mockDismissTo.mockClear();
    mockBack.mockClear();
    mockCanGoBack.mockReturnValue(false);
    mockParams = {};
    usePriorities.setState({ ranking: null, loaded: true, saving: false, saveError: null });
    jest.mocked(Location.requestForegroundPermissionsAsync).mockClear();
    jest.mocked(Location.getForegroundPermissionsAsync).mockClear();
    jest.mocked(Notifications.requestPermissionsAsync).mockClear();
  });

  it("walks through a print before asking for the ranking", async () => {
    await renderInSafeArea(<OnboardingScreen />);

    const headings = screen
      .getAllByRole("header", { includeHiddenElements: true })
      .map((node) => node.props.children);
    expect(headings).toEqual(onboardingSteps.map((step) => step.title));
    expect(headings[0]).toBe("Your first print");
    expect(screen.getByText(/Upload your receipt for review/, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText(/hold your QR payment/, { includeHiddenElements: true })).toBeNull();
    expect(headings[4]).toBe("Get order updates");
    expect(headings[headings.length - 1]).toBe("What matters most?");
  });

  it("opens on the print preview with Next and accessible progress", async () => {
    await renderInSafeArea(<OnboardingScreen />);

    expect(screen.getByRole("progressbar").props.accessibilityValue.text).toBe("Step 1 of 6");
    expect(screen.queryByLabelText(/Slide 1 of/)).toBeNull();
    expect(screen.getByText("Next")).toBeTruthy();
    expect(screen.getByLabelText("Skip to your ranking")).toBeTruthy();
  });

  it("asks for no location and raises no notification dialog on its own", async () => {
    await renderInSafeArea(<OnboardingScreen />);

    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(Location.getForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(screen.queryByPlaceholderText(/address|street|location/i)).toBeNull();
  });

  it("draws the ranking board on the last page, with nothing pre-ranked", async () => {
    await renderInSafeArea(<OnboardingScreen />);

    for (const label of ["Quality", "Speed", "Cost", "Distance"]) {
      const card = screen.getByLabelText(label, { includeHiddenElements: true });
      expect(card.props.accessibilityValue.text).toBe("Not ranked");
    }
  });

  it("does not let an unranked client skip out — Skip goes to the ranking", async () => {
    await renderInSafeArea(<OnboardingScreen />);
    await fireEvent.press(screen.getByLabelText("Skip to your ranking"));
    expect(screen.getByRole("progressbar").props.accessibilityValue.text).toBe("Step 6 of 6");
    expect(screen.getByRole("button", { name: "Save and continue" })).toBeDisabled();
    expect(screen.getByLabelText("Quality")).toBeOnTheScreen();

    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("returns to Settings when a ranked client skips a replay", async () => {
    usePriorities.setState({ ranking: ["quality", "speed", "cost", "distance"] });
    mockParams = { returnTo: "settings" };
    mockCanGoBack.mockReturnValue(true);

    await renderInSafeArea(<OnboardingScreen />);
    await fireEvent.press(screen.getByLabelText("Skip onboarding"));
    expect(mockDismissTo).toHaveBeenCalledWith("/settings");
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("finishes a replay at the existing Settings screen without saving a duplicate ranking", async () => {
    usePriorities.setState({ ranking: ["speed", "cost", "quality", "distance"] });
    mockParams = { returnTo: "settings" };
    mockCanGoBack.mockReturnValue(true);
    await renderInSafeArea(<OnboardingScreen />);
    for (let i = 0; i < 4; i++) {
      await fireEvent.press(screen.getByRole("button", { name: "Next" }));
    }
    await fireEvent.press(screen.getByRole("button", { name: /^(Not now|Next)$/ }));
    expect(screen.getByLabelText("Speed").props.accessibilityValue.text).toBe("Ranked 1");
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(mockDismissTo).toHaveBeenCalledWith("/settings");
    expect(mockReplace).not.toHaveBeenCalled();
    expect(api.savePreferences).not.toHaveBeenCalled();
  });

  it("replaces to the launcher when a ranked client skips with no history", async () => {
    usePriorities.setState({ ranking: ["quality", "speed", "cost", "distance"] });
    mockCanGoBack.mockReturnValue(false);

    await renderInSafeArea(<OnboardingScreen />);
    fireEvent.press(screen.getByLabelText("Skip onboarding"));

    expect(mockReplace).toHaveBeenCalledWith("/");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("keeps the chosen order through a failed first save and opens Home only on success", async () => {
    mockParams = { returnTo: "home" };
    const save = jest.mocked(api.savePreferences)
      .mockRejectedValueOnce(new Error("Offline"))
      .mockImplementationOnce(async (ranking) => ({ ranking, version: 1, updatedAt: null }));
    await renderInSafeArea(<OnboardingScreen />);
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Skip to your ranking"));
    expect(screen.getByText("0 of 4 ranked")).toBeOnTheScreen();
    for (const label of ["Cost", "Quality", "Speed", "Distance"]) {
      await fireEvent.press(screen.getByLabelText(label));
    }
    expect(screen.getByText("4 of 4 ranked")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Save and continue" }));
    expect(await screen.findByText(/Not saved/)).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    const ranking = ["cost", "quality", "speed", "distance"];
    expect(save.mock.calls).toEqual([[ranking], [ranking]]);
    expect(mockReplace).toHaveBeenCalledWith("/(tabs)/home");
  });
});
