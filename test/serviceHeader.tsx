import { fireEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { Stack } from "expo-router";
import { Platform } from "react-native";
import ServiceRoute from "@/app/services";
import type { PlatformSettings } from "@/lib/api";
import { serviceScreenOptions } from "@/lib/navigationHeaders";
import * as api from "@/lib/serviceOrderApi";
import { usePlatformSettings } from "@/store/platformSettings";
import { service } from "@/test/serviceOrder";

function Layout() {
  return (
    <Stack>
      <Stack.Screen name="services" options={serviceScreenOptions()} />
    </Stack>
  );
}

export async function openCategory(os: "ios" | "android" | "web") {
  if (os !== "web") jest.replaceProperty(Platform, "OS", os);
  jest.spyOn(api, "services").mockResolvedValue({ services: [service] });
  usePlatformSettings.setState({ settings: { newOrderFlow: { enabled: true } } as PlatformSettings });
  try {
    await renderRouter({ _layout: Layout, services: ServiceRoute }, {
      initialUrl: "/services?category=marketing_collateral",
    });
    expect(await screen.findByText("Flyers")).toBeTruthy();
    // Android also builds a hidden native bar behind its custom Header.
    const [picker] = screen.getAllByLabelText("Choose theme");
    await fireEvent.press(picker);
    for (const name of ["Light", "Dark", "System"]) {
      expect(await screen.findByLabelText(`${name} theme`)).toBeTruthy();
    }
  } finally {
    jest.restoreAllMocks();
    jest.useRealTimers();
  }
}
