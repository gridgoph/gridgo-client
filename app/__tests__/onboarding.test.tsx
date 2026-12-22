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
const mockBack = jest.fn();
const mockCanGoBack = jest.fn(() => false);
let mockParams: { returnTo?: string | string[] } = {};

jest.mock("expo-router", () => ({
  router: {
    replace: (...args: unknown[]) => mockReplace(...args),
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
    mockBack.mockClear();
    mockCanGoBack.mockReturnValue(false);
    mockParams = {};
    usePriorities.setState({ ranking: null, loaded: true, saving: false, saveError: null });
    jest.mocked(Location.requestForegroundPermissionsAsync).mockClear();
    jest.mocked(Location.getForegroundPermissionsAsync).mockClear();
    jest.mocked(Notifications.requestPermissionsAsync).mockClear();
  });

  it("lays the pages out in the #159 order: tracking, notifications, then the ranking last", async () => {
    await renderInSafeArea(<OnboardingScreen />);

    const headings = screen
      .getAllByRole("header", { includeHiddenElements: true })
      .map((node) => node.props.children);
    expect(headings).toEqual(onboardingSteps.map((step) => step.title));
    expect(headings[0]).toBe("Follow your prints");
    expect(headings[1]).toBe("Get order updates");
    expect(headings[headings.length - 1]).toBe("What matters most?");
  });

  it("opens on the tracking preview with a Next button and the step count", async () => {
    await renderInSafeArea(<OnboardingScreen />);

    expect(screen.getByText("01 / 06")).toBeTruthy();
    expect(screen.getByLabelText("Wave to Xeno")).toBeOnTheScreen();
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
    expect(screen.getByText("06 / 06")).toBeOnTheScreen();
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
    fireEvent.press(screen.getByLabelText("Skip onboarding"));

    expect(mockReplace).toHaveBeenCalledWith("/settings");
    expect(mockBack).not.toHaveBeenCalled();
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
    await fireEvent.press(screen.getByLabelText("Wave to Xeno"));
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
