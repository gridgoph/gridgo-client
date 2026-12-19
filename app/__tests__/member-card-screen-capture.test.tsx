import { act, screen } from "@testing-library/react-native";
import * as ScreenCapture from "expo-screen-capture";
import { Platform } from "react-native";

import MemberCardScreen from "@/app/my-orgs/card";
import * as api from "@/lib/membershipsApi";
import { useMemberships } from "@/store/memberships";
import { useSession } from "@/store/session";
import { monthlyEntry } from "@/test/monthlyMembership";
import { renderScreen } from "@/test/renderScreen";

let mockFocusActive = true;
const mockFocusListeners = new Set<() => void>();

function setScreenFocused(next: boolean) {
  mockFocusActive = next;
  for (const notify of mockFocusListeners) notify();
}

jest.mock("expo-router", () => {
  const { useEffect, useState } = jest.requireActual("react");
  return {
    useFocusEffect: (effect: () => void | (() => void)) => {
      const [focused, setFocused] = useState(mockFocusActive);
      useEffect(() => {
        const sync = () => setFocused(mockFocusActive);
        mockFocusListeners.add(sync);
        return () => {
          mockFocusListeners.delete(sync);
        };
      }, []);
      useEffect(() => {
        if (!focused) return undefined;
        return effect();
      }, [focused, effect]);
    },
  };
});

jest.mock("@/lib/membershipsApi");

const prevent = jest.mocked(ScreenCapture.preventScreenCaptureAsync);
const allow = jest.mocked(ScreenCapture.allowScreenCaptureAsync);
const enableSwitcher = jest.mocked(ScreenCapture.enableAppSwitcherProtectionAsync);
const disableSwitcher = jest.mocked(ScreenCapture.disableAppSwitcherProtectionAsync);

// Each visit holds protection under a tag of its own: "member-card#1", "member-card#2".
const TAG = /^member-card#\d+$/;

const serverTime = "2027-01-01T10:00:00Z";
const issued = {
  serverTime,
  card: {
    ...monthlyEntry,
    name: "Test Member",
    membershipId: monthlyEntry.id,
    token: "a".repeat(43),
    expiresAt: "2027-01-01T10:01:00Z",
  },
};

const originalPlatformOs = Platform.OS;

function setPlatformOs(os: typeof Platform.OS) {
  Object.defineProperty(Platform, "OS", { configurable: true, value: os });
}

beforeEach(() => {
  jest.useFakeTimers();
  mockFocusActive = true;
  mockFocusListeners.clear();
  setPlatformOs(originalPlatformOs);
  useSession.setState({ user: { id: "member", accountType: "individual", role: "client" } as never });
  useMemberships.getState().reset();
  jest.mocked(api.listMemberships).mockResolvedValue({ memberships: [monthlyEntry], matches: [], serverTime });
  jest.mocked(api.issueMemberCard).mockReset().mockResolvedValue(issued);
  prevent.mockReset().mockResolvedValue(undefined);
  allow.mockReset().mockResolvedValue(undefined);
  enableSwitcher.mockReset().mockResolvedValue(undefined);
  disableSwitcher.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  setPlatformOs(originalPlatformOs);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("protects the Member card screen while focused on Android and lifts protection on blur and unmount", async () => {
  setPlatformOs("android");
  const view = await renderScreen(<MemberCardScreen />);
  expect(await screen.findByLabelText("Member QR for Sample Guild")).toBeTruthy();

  expect(prevent).toHaveBeenCalledTimes(1);
  expect(prevent).toHaveBeenCalledWith(expect.stringMatching(TAG));
  expect(allow).not.toHaveBeenCalled();
  expect(enableSwitcher).not.toHaveBeenCalled();
  expect(disableSwitcher).not.toHaveBeenCalled();

  // Leaving the screen while it remains mounted in the stack releases FLAG_SECURE immediately.
  await act(async () => {
    setScreenFocused(false);
  });
  expect(allow).toHaveBeenCalledTimes(1);
  // What is released is the hold this visit took.
  expect(allow).toHaveBeenCalledWith(prevent.mock.calls[0][0]);

  // Returning to the Member card screen re-enables protection.
  await act(async () => {
    setScreenFocused(true);
  });
  expect(prevent).toHaveBeenCalledTimes(2);
  expect(allow).toHaveBeenCalledTimes(1);

  // Navigating back (unmount) releases protection again.
  await view.unmount();
  expect(allow).toHaveBeenCalledTimes(2);
  expect(allow).toHaveBeenLastCalledWith(expect.stringMatching(TAG));
});

it("enables capture and app-switcher protection while focused on iOS and lifts both when left", async () => {
  setPlatformOs("ios");
  const view = await renderScreen(<MemberCardScreen />);
  expect(await screen.findByLabelText("Member QR for Sample Guild")).toBeTruthy();

  expect(prevent).toHaveBeenCalledTimes(1);
  expect(prevent).toHaveBeenCalledWith(expect.stringMatching(TAG));
  expect(enableSwitcher).toHaveBeenCalledTimes(1);
  expect(enableSwitcher).toHaveBeenCalledWith(1);
  expect(allow).not.toHaveBeenCalled();
  expect(disableSwitcher).not.toHaveBeenCalled();

  await act(async () => {
    setScreenFocused(false);
  });
  expect(allow).toHaveBeenCalledTimes(1);
  expect(allow).toHaveBeenCalledWith(expect.stringMatching(TAG));
  expect(disableSwitcher).toHaveBeenCalledTimes(1);

  await view.unmount();
  // Already blurred before unmount, so cleanup does not double-fire.
  expect(allow).toHaveBeenCalledTimes(1);
  expect(disableSwitcher).toHaveBeenCalledTimes(1);
});

it("does not invoke native screen capture APIs on web", async () => {
  setPlatformOs("web");
  const view = await renderScreen(<MemberCardScreen />);
  expect(await screen.findByLabelText("Member QR for Sample Guild")).toBeTruthy();

  expect(prevent).not.toHaveBeenCalled();
  expect(allow).not.toHaveBeenCalled();
  expect(enableSwitcher).not.toHaveBeenCalled();
  expect(disableSwitcher).not.toHaveBeenCalled();

  await view.unmount();
  expect(allow).not.toHaveBeenCalled();
});

it("keeps rendering the member card when native screen-capture calls reject", async () => {
  setPlatformOs("android");
  prevent.mockRejectedValueOnce(new Error("unavailable"));
  allow.mockRejectedValueOnce(new Error("unavailable"));

  const view = await renderScreen(<MemberCardScreen />);
  expect(await screen.findByLabelText("Member QR for Sample Guild")).toBeTruthy();
  expect(prevent).toHaveBeenCalledWith(expect.stringMatching(TAG));

  await view.unmount();
  expect(allow).toHaveBeenCalledWith(expect.stringMatching(TAG));
});
