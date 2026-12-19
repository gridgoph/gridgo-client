import { act, render } from "@testing-library/react-native";
import * as ScreenCapture from "expo-screen-capture";
import { AppState, Platform, type AppStateStatus } from "react-native";

import { usePreventScreenCaptureOnFocus } from "@/hooks/usePreventScreenCaptureOnFocus";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});

const prevent = jest.mocked(ScreenCapture.preventScreenCaptureAsync);
const allow = jest.mocked(ScreenCapture.allowScreenCaptureAsync);
const enableSwitcher = jest.mocked(ScreenCapture.enableAppSwitcherProtectionAsync);
const disableSwitcher = jest.mocked(ScreenCapture.disableAppSwitcherProtectionAsync);

const originalOs = Platform.OS;
const setOs = (os: typeof Platform.OS) => Object.defineProperty(Platform, "OS", { configurable: true, value: os });

function Holder({ name }: { name: string }) {
  usePreventScreenCaptureOnFocus(name);
  return null;
}

/** The app coming back to the foreground, as every listener hears it. */
function appStateListeners() {
  const listeners = new Set<(state: AppStateStatus) => void>();
  jest.spyOn(AppState, "addEventListener").mockImplementation(((type: string, listener: (state: AppStateStatus) => void) => {
    if (type === "change") listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  }) as never);
  return listeners;
}

beforeEach(() => {
  prevent.mockReset().mockResolvedValue(undefined);
  allow.mockReset().mockResolvedValue(undefined);
  enableSwitcher.mockReset().mockResolvedValue(undefined);
  disableSwitcher.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  setOs(originalOs);
  jest.restoreAllMocks();
});

// Review of gridgo-client#693, F2: the app-switcher blur is one switch for the whole app.
it("keeps the iPhone app-switcher blur until the last screen that asked for it has left", async () => {
  setOs("ios");
  const first = await render(<Holder name="member-card" />);
  const second = await render(<Holder name="other-card" />);
  expect(enableSwitcher).toHaveBeenCalledTimes(1);

  await first.unmount();
  expect(disableSwitcher).not.toHaveBeenCalled();

  await second.unmount();
  expect(disableSwitcher).toHaveBeenCalledTimes(1);

  // And it starts again for the next screen.
  const third = await render(<Holder name="member-card" />);
  expect(enableSwitcher).toHaveBeenCalledTimes(2);
  await third.unmount();
  expect(disableSwitcher).toHaveBeenCalledTimes(2);
});

// Review of gridgo-client#693, F3: Android can rebuild the window while the screen stays focused.
it("asks Android for protection again when the app returns, before letting the old hold go", async () => {
  setOs("android");
  const listeners = appStateListeners();
  const view = await render(<Holder name="member-card" />);
  const firstTag = prevent.mock.calls[0][0] as string;
  expect(firstTag).toMatch(/^member-card#\d+$/);
  expect(allow).not.toHaveBeenCalled();

  await act(async () => {
    for (const listener of listeners) listener("background");
  });
  expect(prevent).toHaveBeenCalledTimes(1);

  await act(async () => {
    for (const listener of listeners) listener("active");
  });
  expect(prevent).toHaveBeenCalledTimes(2);
  const secondTag = prevent.mock.calls[1][0] as string;
  expect(secondTag).not.toBe(firstTag);
  // The new hold is asked for first, so the window is never left open in between.
  expect(allow).toHaveBeenCalledTimes(1);
  expect(allow).toHaveBeenCalledWith(firstTag);
  expect(prevent.mock.invocationCallOrder[1]).toBeLessThan(allow.mock.invocationCallOrder[0]);

  await view.unmount();
  expect(allow).toHaveBeenCalledTimes(2);
  expect(allow).toHaveBeenLastCalledWith(secondTag);
  expect(listeners.size).toBe(0);
});

// A late failure of an earlier visit's request drops that visit's tag in the library. With one
// shared tag it dropped the tag of the visit that is on screen now.
it("gives every visit its own tag, so an earlier visit cannot release a later one", async () => {
  setOs("android");
  appStateListeners();
  const first = await render(<Holder name="member-card" />);
  await first.unmount();
  const second = await render(<Holder name="member-card" />);
  const [firstTag, secondTag] = prevent.mock.calls.map(([tag]) => tag);
  expect(secondTag).not.toBe(firstTag);
  expect(allow).toHaveBeenCalledTimes(1);
  expect(allow).toHaveBeenCalledWith(firstTag);
  await second.unmount();
  expect(allow).toHaveBeenLastCalledWith(secondTag);
});

it("does not listen for the app returning on iPhone, where the window is not rebuilt", async () => {
  setOs("ios");
  const listeners = appStateListeners();
  const view = await render(<Holder name="member-card" />);
  expect(listeners.size).toBe(0);
  await view.unmount();
});
