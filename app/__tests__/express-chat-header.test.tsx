import { Stack } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";
import { useState } from "react";
import { Platform } from "react-native";
import { act } from "@testing-library/react-native";

import { ExpressChat } from "@/components/express/ExpressChat";
import * as api from "@/lib/api";
import { pushedScreenOptions } from "@/lib/navigationHeaders";
import { discussingOrder } from "@/test/priceDiscussionFixtures";

it("hides and restores the Android stack header on the same route as Express chat", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  jest.spyOn(api, "getExpressShopChat").mockImplementation(() => new Promise(() => {}));
  const order = discussingOrder();
  let showChat: (open: boolean) => void;
  function Layout() {
    return (
      <Stack>
        <Stack.Screen name="chat" options={pushedScreenOptions("Shop chat")} />
      </Stack>
    );
  }
  function Route() {
    const [open, setOpen] = useState(false);
    showChat = setOpen;
    return open
      ? <ExpressChat order={order} knownName="Print shop" openNow onBack={() => setOpen(false)} />
      : <Stack.Screen options={{ headerShown: true }} />;
  }
  try {
    await renderRouter({ _layout: Layout, chat: Route }, { initialUrl: "/chat" });
    expect(await screen.findByText("Shop chat")).toBeTruthy();
    await act(() => showChat(true));
    expect(screen.getByLabelText("Back")).toBeTruthy();
    expect(screen.queryByText("Shop chat")).toBeNull();
    await act(() => showChat(false));
    expect(await screen.findByText("Shop chat")).toBeTruthy();
  } finally {
    jest.restoreAllMocks();
    jest.useRealTimers();
  }
});
