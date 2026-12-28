import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import type { ReactElement } from "react";
import { BackHandler } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { SafeAreaProvider } from "react-native-safe-area-context";

import OnboardingScreen from "@/app/onboarding";
import * as api from "@/lib/api";
import { onboardingSteps } from "@/data/onboarding";
import { useFirstPrint } from "@/store/firstPrint";
import { usePriorities } from "@/store/priorities";
import { PRODUCT_CATEGORY_SEED } from "@/data/productCategories";

const mockReplace = jest.fn();
const mockDismissTo = jest.fn();
const mockBack = jest.fn();
const mockPush = jest.fn();
const mockCanGoBack = jest.fn(() => false);
let mockParams: { returnTo?: string | string[] } = {};

jest.mock("expo-router", () => ({
  router: {
    replace: (...args: unknown[]) => mockReplace(...args),
    dismissTo: (...args: unknown[]) => mockDismissTo(...args),
    back: (...args: unknown[]) => mockBack(...args),
    push: (...args: unknown[]) => mockPush(...args),
    canGoBack: () => mockCanGoBack(),
  },
  useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]),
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
  getProductCategories: jest.fn(),
}));

/** The drawing that travels through the story, as the screen last asked for it. */
let mockKind: string | null = null;
jest.mock("@/components/onboarding/PrintJourney", () => {
  const { PrintJourney } = jest.requireActual("@/components/onboarding/PrintJourney");
  return { PrintJourney: (props: { kind: string }) => { mockKind = props.kind; return <PrintJourney {...props} />; } };
});

describe("OnboardingScreen", () => {
  beforeEach(() => {
    mockReplace.mockClear();
    mockDismissTo.mockClear();
    mockBack.mockClear();
    mockPush.mockClear();
    jest.mocked(api.savePreferences).mockReset();
    jest.mocked(api.getProductCategories).mockReset().mockResolvedValue(PRODUCT_CATEGORY_SEED);
    useFirstPrint.setState({ owner: null, category: null });
    mockCanGoBack.mockReturnValue(false);
    mockParams = {};
    usePriorities.setState({ ranking: null, loaded: true, saving: false, saveError: null });
    jest.mocked(Location.requestForegroundPermissionsAsync).mockClear();
    jest.mocked(Location.getForegroundPermissionsAsync).mockClear();
    jest.mocked(Notifications.requestPermissionsAsync).mockClear();
  });

  const step = () => screen.getByRole("progressbar").props.accessibilityValue.text;
  const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));
  const swipe = (translationX: number, end: State = State.END) => act(async () => {
    fireGestureHandler(getByGestureTestId("onboarding-swipe"), [
      { state: State.BEGAN, translationX: 0 },
      { state: State.ACTIVE, translationX: translationX / 2 },
      { state: State.ACTIVE, translationX },
      { state: end, translationX },
    ]);
  });
  /** How far across the first page sits, in points. 0 is at rest. */
  const firstPageX = () => {
    const { value } = screen.getByTestId("onboarding-page-0", { includeHiddenElements: true }).props.jestAnimatedStyle;
    return (value.transform as { translateX: number }[])[0].translateX;
  };

  it("asks what to print, tells the story, then asks for the ranking", async () => {
    await renderInSafeArea(<OnboardingScreen />);

    const headings = screen
      .getAllByRole("header", { includeHiddenElements: true })
      .map((node) => node.props.children);
    expect(headings).toEqual(onboardingSteps.map((page) => page.title));
    expect(headings[0]).toBe("What do you want to print first?");
    expect(screen.getByText(/Upload your receipt and follow its review/, { includeHiddenElements: true })).toBeTruthy();
    expect(headings.slice(4, 6)).toEqual(["Get order updates", "What matters most?"]);
  });

  it("opens on the question, which can wait, with accessible progress", async () => {
    await renderInSafeArea(<OnboardingScreen />);

    expect(step()).toBe("Step 1 of 7");
    expect(screen.getAllByRole("radio").length).toBeGreaterThan(1);
    expect(screen.queryByRole("radio", { checked: true })).toBeNull();
    expect(screen.getByLabelText("Skip to your ranking")).toBeTruthy();
    await press("Not sure yet");
    expect(step()).toBe("Step 2 of 7");
  });

  it("remembers the answer when the app is closed in the middle, for that account only", async () => {
    const first = await renderInSafeArea(<OnboardingScreen />);
    await fireEvent.press(screen.getByRole("radio", { name: /Merch/ }));
    await press("Next");
    expect(screen.getByText("Follow your merch", { includeHiddenElements: true })).toBeTruthy();
    expect(mockKind).toBe("shirt");
    const kept = JSON.parse((await AsyncStorage.getItem("gridgo.client.firstPrint.v1"))!);
    expect(kept.state).toEqual({ owner: null, category: "corporate_event_merch" });
    await first.unmount();

    const again = await renderInSafeArea(<OnboardingScreen />);
    expect(step()).toBe("Step 1 of 7");
    expect(screen.getByRole("radio", { checked: true, name: /Merch/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next" })).toBeTruthy();
    await again.unmount();

    useFirstPrint.setState({ owner: "another-client" });
    await renderInSafeArea(<OnboardingScreen />);
    expect(screen.queryByRole("radio", { checked: true })).toBeNull();
  });

  it("turns one page per swipe, both ways, and stops at an unsaved ranking", async () => {
    await renderInSafeArea(<OnboardingScreen />);
    await swipe(-300);
    expect(step()).toBe("Step 2 of 7");
    await swipe(300);
    expect(step()).toBe("Step 1 of 7");
    await swipe(-20);
    expect(step()).toBe("Step 1 of 7");
    for (let i = 0; i < 8; i++) await swipe(-300);
    expect(step()).toBe("Step 6 of 7");
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("puts the page back when a call or another app interrupts the swipe", async () => {
    await renderInSafeArea(<OnboardingScreen />);
    await swipe(-300, State.CANCELLED);
    expect(firstPageX()).toBeLessThan(-50);
    await waitFor(() => expect(firstPageX()).toBeCloseTo(0));
    expect(step()).toBe("Step 1 of 7");
  });

  it("asks GRIDGO for the categories, so an added or removed one shows to a new customer", async () => {
    const [removed, ...rest] = PRODUCT_CATEGORY_SEED;
    const added = { ...removed, code: "large_banners", name: "Large banners" };
    jest.mocked(api.getProductCategories).mockResolvedValue([...rest, added]);
    await renderInSafeArea(<OnboardingScreen />);
    expect(await screen.findByRole("radio", { name: /Large banners/ })).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(rest.length + 1);
  });

  it("leaves the tiles alone when the categories arrive after the page was left", async () => {
    let arrive: (tree: typeof PRODUCT_CATEGORY_SEED) => void = () => undefined;
    jest.mocked(api.getProductCategories).mockReturnValue(new Promise((resolve) => { arrive = resolve; }));
    await renderInSafeArea(<OnboardingScreen />);
    const names = () => screen.getAllByRole("radio").map((tile) => tile.props.accessibilityLabel);
    const before = names();
    await fireEvent.press(screen.getByRole("radio", { name: /Awards/ }));
    await press("Next");
    await act(async () => { arrive([...PRODUCT_CATEGORY_SEED].reverse()); });
    await fireEvent.press(screen.getByLabelText("Previous step"));
    expect(names()).toEqual(before);
    expect(screen.getByRole("radio", { checked: true, name: /Awards/ })).toBeTruthy();
  });

  it("keeps the built-in categories when GRIDGO cannot be reached", async () => {
    jest.mocked(api.getProductCategories).mockRejectedValue(new Error("Offline"));
    await renderInSafeArea(<OnboardingScreen />);
    expect(screen.getAllByRole("radio")).toHaveLength(PRODUCT_CATEGORY_SEED.length);
  });

  it("turns the page back on Android back, and leaves only from the first page", async () => {
    const add = jest.spyOn(BackHandler, "addEventListener");
    await renderInSafeArea(<OnboardingScreen />);
    const onBack = add.mock.calls.at(-1)![1] as () => boolean;
    await press("Not sure yet");
    await press("Next");
    expect(step()).toBe("Step 3 of 7");
    let handled = false;
    await act(async () => { handled = onBack(); });
    expect(handled).toBe(true);
    expect(step()).toBe("Step 2 of 7");
    await act(async () => { onBack(); });
    await act(async () => { handled = onBack(); });
    expect(handled).toBe(false);
    add.mockRestore();
  });

  it("asks for no location and raises no notification dialog on its own", async () => {
    await renderInSafeArea(<OnboardingScreen />);

    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(Location.getForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(screen.queryByPlaceholderText(/address|street|location/i)).toBeNull();
  });

  it("draws the ranking board with nothing pre-ranked", async () => {
    await renderInSafeArea(<OnboardingScreen />);

    for (const label of ["Quality", "Speed", "Cost", "Distance"]) {
      const card = screen.getByLabelText(label, { includeHiddenElements: true });
      expect(card.props.accessibilityValue.text).toBe("Not ranked");
    }
  });

  it("does not let an unranked client skip out — Skip goes to the ranking", async () => {
    await renderInSafeArea(<OnboardingScreen />);
    await fireEvent.press(screen.getByLabelText("Skip to your ranking"));
    expect(screen.getByRole("progressbar").props.accessibilityValue.text).toBe("Step 6 of 7");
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
    await press("Not sure yet");
    for (let i = 0; i < 3; i++) await press("Next");
    await fireEvent.press(screen.getByRole("button", { name: /^(Not now|Next)$/ }));
    expect(screen.getByLabelText("Speed").props.accessibilityValue.text).toBe("Ranked 1");
    await press("Done");
    expect(step()).toBe("Step 7 of 7");
    expect(mockDismissTo).not.toHaveBeenCalled();
    await press("Back to Settings");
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

  it("keeps the chosen order through a failed first save and shows the result only on success", async () => {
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
    expect(step()).toBe("Step 6 of 7");
    await press("Try again");
    const ranking = ["cost", "quality", "speed", "distance"];
    expect(save.mock.calls).toEqual([[ranking], [ranking]]);
    expect(step()).toBe("Step 7 of 7");
    expect(screen.getByRole("header").props.children).toBe("Your first print,\nlowest cost first");
    expect(mockReplace).not.toHaveBeenCalled();
    await press("Go to Home");
    expect(mockReplace).toHaveBeenCalledWith("/(tabs)/home");
    expect(mockPush).not.toHaveBeenCalled();
  });
});
