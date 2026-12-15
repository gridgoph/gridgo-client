import { HeaderNotificationBell } from "@/components/HeaderNotificationBell";
import { HeaderThemeButton } from "@/components/HeaderThemeButton";
import { Platform } from "react-native";

import { PushedStackHeader } from "@/components/PushedStackHeader";
import { pushedScreenOptions } from "@/lib/navigationHeaders";

// The header bell (#230) navigates with expo-router, which Jest does not
// transform; tests mock it, as every screen test does.
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));

describe("pushedScreenOptions on Android", () => {
  it("uses the one-inset header so the status bar is not padded twice", () => {
    jest.replaceProperty(Platform, "OS", "android");
    try {
      expect(pushedScreenOptions("Sign in").header).toBe(PushedStackHeader);
      expect(pushedScreenOptions("New request").statusBarTranslucent).toBe(true);
    } finally {
      jest.restoreAllMocks();
    }
  });
});

it.each(["android", "ios"] as const)("keeps hooks in mounted %s header controls", (os) => {
  jest.replaceProperty(Platform, "OS", os);
  try {
    const right = pushedScreenOptions("Inbox", { bell: os === "ios" }).headerRight;
    const control = os === "android" ? HeaderThemeButton : HeaderNotificationBell;
    expect(right?.()?.type).toBe(control);
  } finally {
    jest.restoreAllMocks();
  }
});
